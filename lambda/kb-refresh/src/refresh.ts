import { documentHash } from '../../../Backend/src/services/rag/chunker.js';
import { LAB_TESTS_PATH, parseIndex, parseTestPage } from '../../../Backend/src/services/rag/medlineplusParser.js';
import type { PageStore } from './s3store.js';

/** Stop starting new pages when less than this much Lambda time is left (a page takes a few seconds). */
export const STOP_BEFORE_END_MS = 90_000;

/** What can be sent to the Lambda (all optional). */
export interface RefreshEvent {
  /** Only the first N pages (for a quick test run). */
  limit?: number;
  /** Save every page again, even unchanged ones. */
  refresh?: boolean;
  /** Page number to start at (set by the Lambda itself when it hands over). */
  cursor?: number;
  /** How many hand-overs happened in this run so far (set by the Lambda itself). */
  continuation?: number;
}

/** What one run reports (also written to the CloudWatch log). */
export interface RefreshSummary {
  status: 'done' | 'continued' | 'stopped';
  pagesFound: number;
  from: number;
  /** Next page to process when the run was handed over or stopped. */
  nextCursor: number | null;
  /** New or changed pages saved to S3. */
  saved: number;
  unchanged: number;
  failed: { testId: string; reason: string }[];
}

/** Everything the refresh job uses, passed in so it can be tested without AWS. */
export interface RefreshDeps {
  fetchPage: (path: string) => Promise<string>;
  store: PageStore;
  /** Starts a fresh Lambda run with this event (used when time runs low). */
  continueRun: (event: RefreshEvent) => Promise<void>;
  /** Milliseconds left in this Lambda run. */
  remainingMs: () => number;
  /** Polite wait between page downloads. */
  pause: () => Promise<void>;
  log: (entry: Record<string, unknown>) => void;
  maxContinuations: number;
}

/**
 * Fetches every MedlinePlus lab-test page, cleans it, and saves new or changed ones to S3.
 * Unchanged pages (same content hash) are not written, so S3 only announces real changes.
 * No embedding happens here: the backend's ingest worker embeds saved pages with its own model.
 * When the Lambda is about to run out of time it hands the rest to a fresh run.
 * @param event - Options for this run
 * @param deps - Network, AWS, and timing helpers
 * @returns What happened
 * @throws {Error} When the page index cannot be read
 */
export async function runRefresh(event: RefreshEvent, deps: RefreshDeps): Promise<RefreshSummary> {
  const allSlugs = parseIndex(await deps.fetchPage(LAB_TESTS_PATH));
  const slugs = event.limit && event.limit > 0 ? allSlugs.slice(0, event.limit) : allSlugs;
  const from = Math.max(0, event.cursor ?? 0);
  const summary: RefreshSummary = { status: 'done', pagesFound: allSlugs.length, from, nextCursor: null, saved: 0, unchanged: 0, failed: [] };

  for (let index = from; index < slugs.length; index += 1) {
    if (deps.remainingMs() < STOP_BEFORE_END_MS) {
      const continuation = (event.continuation ?? 0) + 1;
      summary.nextCursor = index;
      if (continuation > deps.maxContinuations) {
        summary.status = 'stopped';
      } else {
        await deps.continueRun({ ...event, cursor: index, continuation });
        summary.status = 'continued';
      }
      break;
    }

    const testId = slugs[index]!;
    try {
      const doc = parseTestPage(await deps.fetchPage(`${LAB_TESTS_PATH}${testId}/`), testId);
      if (!doc) throw new Error('page has no title or sections');

      const hash = documentHash(doc);
      const savedHash = event.refresh ? null : await deps.store.getDocHash(testId);
      if (savedHash === hash) {
        summary.unchanged += 1;
      } else {
        await deps.store.putDocument(doc, hash);
        summary.saved += 1;
        deps.log({ level: 'info', message: 'Page saved', testId, sections: doc.sections.length, page: index + 1, of: slugs.length });
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      summary.failed.push({ testId, reason });
      deps.log({ level: 'error', message: 'Page failed', testId, reason });
    }
    await deps.pause();
  }

  deps.log({ level: 'info', message: 'Refresh finished', ...summary, failed: summary.failed.length });
  return summary;
}
