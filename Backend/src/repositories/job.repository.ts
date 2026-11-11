import type { JobType } from '../constants/index.js';
import type { Queryable } from '../db/pool.js';

/**
 * Queues a job for the worker. Call it in the same transaction as the report's status
 * change, so a report never waits on a job that doesn't exist.
 * @param db - Transaction client
 * @param reportId - The report to work on
 * @param type - parse or explain
 */
export async function enqueueJob(db: Queryable, reportId: string, type: JobType): Promise<void> {
  await db.query('INSERT INTO jobs (report_id, type) VALUES ($1, $2)', [reportId, type]);
}
