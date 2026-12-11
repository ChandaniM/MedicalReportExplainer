import { config } from '../../config/index.js';
import { REPORT_STATUS } from '../../constants/index.js';
import { readReportDocument, REPORT_DOCUMENT, writeReportDocument } from '../storage.service.js';

/** The two background jobs whose status is stored next to the report. */
export const JOB_KIND = Object.freeze({
  EXTRACTION: REPORT_DOCUMENT.EXTRACTION_STATUS,
  EXPLANATION: REPORT_DOCUMENT.EXPLANATION_STATUS,
});

export type JobKind = (typeof JOB_KIND)[keyof typeof JOB_KIND];

type JobState = (typeof REPORT_STATUS)[keyof typeof REPORT_STATUS];

/** Contents of a report's job status document. */
interface JobStatusDocument {
  status: JobState;
  startedAt: string;
  finishedAt?: string;
}

/**
 * Stores where a job stands. Kept in the object store (not in memory) so that every server
 * instance, and a server that restarted, gives the same answer.
 * @param id - Report id
 * @param kind - Which job
 * @param status - Its new status
 * @param startedAt - When the current run started (kept from the "processing" write)
 */
async function writeJobStatus(id: string, kind: JobKind, status: JobState, startedAt: string): Promise<void> {
  const doc: JobStatusDocument = { status, startedAt, ...(status === REPORT_STATUS.PROCESSING ? {} : { finishedAt: new Date().toISOString() }) };
  await writeReportDocument(id, kind, doc);
}

/**
 * Marks a job as started.
 * @param id - Report id
 * @param kind - Which job
 */
export async function markJobProcessing(id: string, kind: JobKind): Promise<void> {
  await writeJobStatus(id, kind, REPORT_STATUS.PROCESSING, new Date().toISOString());
}

/**
 * Marks a job as finished, successfully or not.
 * @param id - Report id
 * @param kind - Which job
 * @param status - "done" or "failed"
 */
export async function markJobFinished(id: string, kind: JobKind, status: typeof REPORT_STATUS.DONE | typeof REPORT_STATUS.FAILED): Promise<void> {
  const current = await readReportDocument<JobStatusDocument>(id, kind);
  await writeJobStatus(id, kind, status, current?.startedAt ?? new Date().toISOString());
}

/**
 * Reads where a job stands. A run that has been "processing" for longer than JOB_STALE_AFTER_MS
 * crashed or timed out, so it is reported as "failed" and can be started again.
 * @param id - Report id
 * @param kind - Which job
 * @returns The status, or null when the job was never started
 */
export async function readJobStatus(id: string, kind: JobKind): Promise<JobState | null> {
  const doc = await readReportDocument<JobStatusDocument>(id, kind);
  if (!doc) return null;
  if (doc.status === REPORT_STATUS.PROCESSING && Date.now() - Date.parse(doc.startedAt) > config.backgroundJobs.staleAfterMs) {
    return REPORT_STATUS.FAILED;
  }
  return doc.status;
}
