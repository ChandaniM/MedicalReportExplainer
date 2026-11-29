import { describe, expect, it, vi } from 'vitest';
import { decodeS3Key, handleMessage, type IngestWorkerDeps, RETRY_AFTER_FAILURE_MS, runIngestWorker, toLabTestDocument } from '../src/services/rag/ingestWorker.js';

const BUCKET = 'medical-knowledge-test';
const PREFIX = 'knowledge/medlineplus/';
const page = (testId: string) => ({ testId, title: testId, sections: [{ heading: 'What is it?', text: 'A test.' }] });

/**
 * An S3 "new file" message, as SQS delivers it.
 * @param key - Object key (URL-encoded, as in real events)
 * @param bucket - Bucket name
 * @param eventName - S3 event name
 */
const s3Message = (key: string, bucket = BUCKET, eventName = 'ObjectCreated:Put') => ({
  receiptHandle: `rh-${key}`,
  body: JSON.stringify({ Records: [{ eventName, s3: { bucket: { name: bucket }, object: { key } } }] }),
});

/**
 * Fake helpers: pages from memory, and a recorded log.
 * @param overrides - Helpers to replace
 */
function fakeDeps(overrides: Partial<IngestWorkerDeps> = {}): IngestWorkerDeps {
  return {
    receive: vi.fn(async () => []),
    remove: vi.fn(async () => undefined),
    readPage: vi.fn(async (_bucket: string, key: string) => page(key.slice(PREFIX.length, -'.json'.length))),
    prepare: vi.fn(async () => undefined),
    ingest: vi.fn(async () => ({ result: 'stored' as const, passages: 4 })),
    log: vi.fn(),
    wait: vi.fn(async () => undefined),
    bucket: BUCKET,
    prefix: PREFIX,
    ...overrides,
  };
}

describe('handleMessage', () => {
  it('reads the page named in the S3 event, ingests it, then deletes the message', async () => {
    const deps = fakeDeps();
    expect(await handleMessage(s3Message(`${PREFIX}hemoglobin-test.json`), deps)).toBe('ingested');

    expect(deps.readPage).toHaveBeenCalledWith(BUCKET, `${PREFIX}hemoglobin-test.json`);
    expect(vi.mocked(deps.ingest).mock.calls[0]![0]).toMatchObject({ testId: 'hemoglobin-test' });
    expect(deps.remove).toHaveBeenCalledWith(`rh-${PREFIX}hemoglobin-test.json`);
  });

  it("deletes and ignores S3's setup test message", async () => {
    const deps = fakeDeps();
    const message = { receiptHandle: 'rh-test', body: JSON.stringify({ Service: 'Amazon S3', Event: 's3:TestEvent', Bucket: BUCKET }) };
    expect(await handleMessage(message, deps)).toBe('ignored');
    expect(deps.remove).toHaveBeenCalledWith('rh-test');
    expect(deps.ingest).not.toHaveBeenCalled();
  });

  it('skips files from another bucket or folder, and deletes the message', async () => {
    const deps = fakeDeps();
    expect(await handleMessage(s3Message(`${PREFIX}cbc.json`, 'someone-elses-bucket'), deps)).toBe('ignored');
    expect(await handleMessage(s3Message('reports/abc.json'), deps)).toBe('ignored');
    expect(deps.readPage).not.toHaveBeenCalled();
    expect(deps.remove).toHaveBeenCalledTimes(2);
  });

  it('deletes a message that is not JSON', async () => {
    const deps = fakeDeps();
    expect(await handleMessage({ receiptHandle: 'rh-bad', body: 'not json' }, deps)).toBe('ignored');
    expect(deps.remove).toHaveBeenCalledWith('rh-bad');
  });

  it('leaves the message in the queue when embedding or Qdrant fails, so it is tried again', async () => {
    const deps = fakeDeps({ ingest: vi.fn(async () => Promise.reject(new Error('Ollama is not running'))) });
    expect(await handleMessage(s3Message(`${PREFIX}cbc.json`), deps)).toBe('failed');
    expect(deps.remove).not.toHaveBeenCalled();
  });

  it('rejects a file whose page does not match its name', async () => {
    const deps = fakeDeps({ readPage: vi.fn(async () => page('cbc')) });
    expect(await handleMessage(s3Message(`${PREFIX}hemoglobin-test.json`), deps)).toBe('failed');
    expect(deps.ingest).not.toHaveBeenCalled();
  });
});

describe('page checks', () => {
  it('decodes S3 event keys', () => {
    expect(decodeS3Key('knowledge/medlineplus/a+b%2Bc.json')).toBe('knowledge/medlineplus/a b+c.json');
  });

  it('accepts only lab-test pages', () => {
    expect(toLabTestDocument(page('cbc'), 'cbc').testId).toBe('cbc');
    expect(() => toLabTestDocument({ foo: 1 }, 'cbc')).toThrow('not a lab-test page');
  });
});

describe('runIngestWorker', () => {
  it('prepares Qdrant once, handles messages until stopped', async () => {
    const controller = new AbortController();
    const deps = fakeDeps({
      receive: vi
        .fn()
        .mockResolvedValueOnce([s3Message(`${PREFIX}cbc.json`), s3Message(`${PREFIX}hemoglobin-test.json`)])
        .mockImplementationOnce(async () => {
          controller.abort();
          return [];
        }),
    });

    await runIngestWorker(deps, controller.signal);
    expect(deps.prepare).toHaveBeenCalledTimes(1);
    expect(deps.ingest).toHaveBeenCalledTimes(2);
    expect(deps.wait).not.toHaveBeenCalled();
  });

  it('waits before asking again after a failure', async () => {
    const controller = new AbortController();
    const deps = fakeDeps({
      prepare: vi.fn().mockRejectedValueOnce(new Error('Qdrant not reachable')).mockResolvedValue(undefined),
      wait: vi.fn(async () => controller.abort()),
    });

    await runIngestWorker(deps, controller.signal);
    expect(deps.wait).toHaveBeenCalledWith(RETRY_AFTER_FAILURE_MS, controller.signal);
    expect(deps.log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error', reason: 'Qdrant not reachable' }));
  });
});
