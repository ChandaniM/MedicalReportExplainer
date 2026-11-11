import type { JobType, ReportStatus } from '../constants/index.js';
import type { Queryable } from '../db/pool.js';
import type { Report, ReportListItem } from '../types/models.js';

interface ReportRow {
  id: string;
  status: ReportStatus;
  file_key: string;
  file_mime: string;
  original_filename: string | null;
  lab_name: string | null;
  report_date: string | null;
  error_message: string | null;
  failed_step: JobType | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Maps a database row to a report.
 * @param row - A reports row
 * @returns The report
 */
function toReport(row: ReportRow): Report {
  return {
    id: row.id,
    status: row.status,
    fileKey: row.file_key,
    fileMime: row.file_mime,
    originalFilename: row.original_filename,
    labName: row.lab_name,
    reportDate: row.report_date,
    errorMessage: row.error_message,
    failedStep: row.failed_step,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export interface NewReport {
  id: string;
  userId: string;
  status: ReportStatus;
  fileKey: string;
  fileMime: string;
  originalFilename: string | null;
}

/**
 * Inserts a report.
 * @param db - Pool or transaction client
 * @param report - The new report
 * @returns The created report
 */
export async function createReport(db: Queryable, report: NewReport): Promise<Report> {
  const { rows } = await db.query<ReportRow>(
    `INSERT INTO reports (id, user_id, status, file_key, file_mime, original_filename)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [report.id, report.userId, report.status, report.fileKey, report.fileMime, report.originalFilename],
  );
  return toReport(rows[0] as ReportRow);
}

/**
 * Finds a report only if it belongs to the user, so other users' ids look like 404s.
 * @param db - Pool or transaction client
 * @param userId - The requesting user
 * @param reportId - The report id
 * @param forUpdate - Lock the row until the transaction ends, to serialise status changes
 * @returns The report, or null
 */
export async function findOwnedReport(
  db: Queryable,
  userId: string,
  reportId: string,
  forUpdate = false,
): Promise<Report | null> {
  const { rows } = await db.query<ReportRow>(
    `SELECT * FROM reports WHERE id = $1 AND user_id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [reportId, userId],
  );
  return rows[0] ? toReport(rows[0]) : null;
}

/**
 * Lists a user's reports, newest first, with how many values were flagged.
 * @param db - Pool or transaction client
 * @param userId - The user
 * @returns The report summaries
 */
export async function listReports(db: Queryable, userId: string): Promise<ReportListItem[]> {
  const { rows } = await db.query<{
    id: string;
    status: ReportStatus;
    lab_name: string | null;
    report_date: string | null;
    created_at: Date;
    flagged_count: number;
  }>(
    `SELECT r.id, r.status, r.lab_name, r.report_date, r.created_at,
            COUNT(t.id) FILTER (WHERE t.flag IN ('critical_low', 'low', 'high', 'critical_high'))::int AS flagged_count
       FROM reports r
       LEFT JOIN test_results t ON t.report_id = r.id
      WHERE r.user_id = $1
      GROUP BY r.id
      ORDER BY r.created_at DESC`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    labName: row.lab_name,
    reportDate: row.report_date,
    createdAt: row.created_at.toISOString(),
    flaggedCount: row.flagged_count,
  }));
}

/**
 * Moves a report to a new status and clears any earlier failure.
 * @param db - Pool or transaction client
 * @param reportId - The report
 * @param status - The new status
 * @returns The updated report
 */
export async function setReportStatus(db: Queryable, reportId: string, status: ReportStatus): Promise<Report> {
  const { rows } = await db.query<ReportRow>(
    `UPDATE reports SET status = $2, error_message = NULL, failed_step = NULL WHERE id = $1 RETURNING *`,
    [reportId, status],
  );
  return toReport(rows[0] as ReportRow);
}

/**
 * Deletes a report. Results, explanations and jobs go with it (ON DELETE CASCADE).
 * @param db - Pool or transaction client
 * @param reportId - The report
 */
export async function deleteReport(db: Queryable, reportId: string): Promise<void> {
  await db.query('DELETE FROM reports WHERE id = $1', [reportId]);
}

/**
 * Lists the storage keys of every file a user has uploaded.
 * @param db - Pool or transaction client
 * @param userId - The user
 * @returns The file keys
 */
export async function listFileKeysForUser(db: Queryable, userId: string): Promise<string[]> {
  const { rows } = await db.query<{ file_key: string }>('SELECT file_key FROM reports WHERE user_id = $1', [userId]);
  return rows.map((row) => row.file_key);
}
