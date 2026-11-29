import { describe, expect, it, vi } from 'vitest';
import { documentHash } from '../../../Backend/src/services/rag/chunker.js';
import { parseTestPage } from '../../../Backend/src/services/rag/medlineplusParser.js';
import { type RefreshDeps, runRefresh, STOP_BEFORE_END_MS } from '../src/refresh.js';

const INDEX = '<a href="/lab-tests/cbc/">CBC</a><a href="/lab-tests/hemoglobin-test/">Hb</a><a href="/lab-tests/urine-test/">Urine</a>';
/** A small lab-test page. */
const page = (title: string) => `<h1>${title}</h1><h2>What is it?</h2><p>${title} is a test.</p><h2>What do the results mean?</h2><p>Results.</p>`;
/** The content hash of the fake page for a test. */
const hashOf = (testId: string) => documentHash(parseTestPage(page(testId), testId)!);

/**
 * Fake helpers: pages from memory, an in-memory page store, and plenty of time.
 * @param overrides - Helpers to replace
 */
function fakeDeps(overrides: Partial<RefreshDeps> = {}) {
  const saved = new Map<string, string>();
  const deps: RefreshDeps = {
    fetchPage: vi.fn(async (path: string) => (path === '/lab-tests/' ? INDEX : page(path.split('/')[2]!))),
    store: {
      getDocHash: vi.fn(async (testId: string) => saved.get(testId) ?? null),
      putDocument: vi.fn(async (doc, docHash) => {
        saved.set(doc.testId, docHash);
      }),
    },
    continueRun: vi.fn(async () => undefined),
    remainingMs: () => 15 * 60_000,
    pause: async () => undefined,
    log: vi.fn(),
    maxContinuations: 5,
    ...overrides,
  };
  return { deps, saved };
}

describe('runRefresh', () => {
  it('saves every new page as a cleaned document with its content hash', async () => {
    const { deps } = fakeDeps();
    const summary = await runRefresh({}, deps);

    expect(summary).toMatchObject({ status: 'done', pagesFound: 3, saved: 3, unchanged: 0, failed: [] });
    const [doc, hash] = vi.mocked(deps.store.putDocument).mock.calls[0]!;
    expect(doc).toMatchObject({ testId: 'cbc', title: 'cbc' });
    expect(hash).toBe(hashOf('cbc'));
  });

  it('does not save pages whose content did not change', async () => {
    const { deps, saved } = fakeDeps();
    saved.set('cbc', hashOf('cbc'));
    saved.set('hemoglobin-test', 'old');

    const summary = await runRefresh({}, deps);
    expect(summary).toMatchObject({ saved: 2, unchanged: 1 });
    expect(vi.mocked(deps.store.putDocument).mock.calls.map(([doc]) => doc.testId)).toEqual(['hemoglobin-test', 'urine-test']);
  });

  it('saves everything again with refresh: true', async () => {
    const { deps, saved } = fakeDeps();
    saved.set('cbc', hashOf('cbc'));
    expect((await runRefresh({ refresh: true }, deps)).saved).toBe(3);
    expect(deps.store.getDocHash).not.toHaveBeenCalled();
  });

  it('only does the first N pages with limit', async () => {
    const { deps } = fakeDeps();
    expect((await runRefresh({ limit: 1 }, deps)).saved).toBe(1);
  });

  it('hands the rest to a fresh run when time runs low', async () => {
    let left = STOP_BEFORE_END_MS + 1;
    const { deps } = fakeDeps({ remainingMs: () => left, pause: async () => void (left = STOP_BEFORE_END_MS - 1) });

    const summary = await runRefresh({ refresh: true }, deps);
    expect(summary).toMatchObject({ status: 'continued', saved: 1, nextCursor: 1 });
    expect(deps.continueRun).toHaveBeenCalledWith({ refresh: true, cursor: 1, continuation: 1 });
  });

  it('starts from the cursor it was handed', async () => {
    const { deps } = fakeDeps();
    const summary = await runRefresh({ cursor: 2, continuation: 1 }, deps);
    expect(summary).toMatchObject({ from: 2, saved: 1 });
  });

  it('stops instead of handing over forever', async () => {
    const { deps } = fakeDeps({ remainingMs: () => 0 });
    const summary = await runRefresh({ cursor: 1, continuation: 5 }, deps);
    expect(summary).toMatchObject({ status: 'stopped', nextCursor: 1, saved: 0 });
    expect(deps.continueRun).not.toHaveBeenCalled();
  });

  it('records a failing page and carries on with the next', async () => {
    const { deps } = fakeDeps({
      fetchPage: vi.fn(async (path: string) => {
        if (path === '/lab-tests/') return INDEX;
        if (path.includes('hemoglobin')) throw new Error('HTTP 404');
        return page(path.split('/')[2]!);
      }),
    });
    const summary = await runRefresh({}, deps);
    expect(summary).toMatchObject({ saved: 2, failed: [{ testId: 'hemoglobin-test', reason: 'HTTP 404' }] });
  });

  it('records an S3 error for that page and carries on', async () => {
    const { deps } = fakeDeps();
    vi.mocked(deps.store.putDocument).mockRejectedValueOnce(new Error('AccessDenied'));
    const summary = await runRefresh({}, deps);
    expect(summary).toMatchObject({ saved: 2, failed: [{ testId: 'cbc', reason: 'AccessDenied' }] });
  });
});
