import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import { fileTypeFromBuffer } from 'file-type';

import {
  ALLOWED_UPLOADS,
  ERROR_CODE,
  HTTP_STATUS,
  JOB_TYPE,
  REPORT_STATUS,
  RETRY_TARGET,
  type ReportStatus,
} from '../constants/index.js';
import { withTransaction } from '../db/pool.js';
import { deleteExplanations, listExplanations } from '../repositories/explanation.repository.js';
import { enqueueJob } from '../repositories/job.repository.js';
import {
  createReport,
  deleteReport as deleteReportRow,
  findOwnedReport,
  listReports as listReportRows,
  setReportStatus,
} from '../repositories/report.repository.js';
import {
  listTestResults,
  replaceTestResults,
  type EditedRow,
  type KeptRow,
} from '../repositories/testResult.repository.js';
import type {
  Explanation,
  PublicReport,
  Report,
  ReportListItem,
  TestInput,
  TestResult,
} from '../types/models.js';
import { AppError } from '../utils/AppError.js';
import type { ServiceDeps } from './deps.js';
import { removeFiles } from './storage/removeFiles.js';

export interface ReportStatusResult {
  id: string;
  status: ReportStatus;
}

export interface ReportDetail {
  report: PublicReport;
  tests: TestResult[];
  explanations: Explanation[];
}

/**
 * Builds the 404 used for missing and other users' reports alike, so ids can't be probed.
 * @returns The error
 */
function reportNotFound(): AppError {
  return new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODE.NOT_FOUND, 'Report not found.');
}

/**
 * Drops server-only fields before a report leaves the API.
 * @param report - The stored report
 * @returns The client view
 */
function toPublicReport(report: Report): PublicReport {
  const { fileKey: _omit, ...rest } = report;
  return rest;
}

/**
 * Loads a report the user owns.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @returns The report
 * @throws {AppError} 404 when missing or owned by someone else
 */
async function requireOwnedReport(deps: ServiceDeps, userId: string, reportId: string): Promise<Report> {
  const report = await findOwnedReport(deps.db, userId, reportId);
  if (!report) throw reportNotFound();
  return report;
}

/**
 * Stores an uploaded report and queues it for reading. The type is detected from the
 * file's first bytes, never from its name or the browser's claim. The report row and
 * its parse job are written in one transaction.
 * @param deps - Service dependencies
 * @param userId - The uploader
 * @param file - The uploaded bytes and original name
 * @returns The new report's id and status
 * @throws {AppError} 415 UNSUPPORTED_FILE, or 502 STORAGE_ERROR when the file can't be saved
 */
export async function uploadReport(
  deps: ServiceDeps,
  userId: string,
  file: { buffer: Buffer; filename: string | null },
): Promise<ReportStatusResult> {
  const detected = await fileTypeFromBuffer(file.buffer);
  const extension = detected ? ALLOWED_UPLOADS[detected.mime] : undefined;
  if (!detected || !extension) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ERROR_CODE.UNSUPPORTED_FILE, 'Please upload a PDF, JPG, PNG or WEBP file.');
  }

  const reportId = randomUUID();
  const fileKey = `reports/${userId}/${reportId}.${extension}`;
  try {
    await deps.storage.put(fileKey, file.buffer, detected.mime);
  } catch (error) {
    deps.log.error({ err: error, reportId }, 'File upload to storage failed');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODE.STORAGE_ERROR, 'We could not save your file. Please try again.');
  }

  try {
    const report = await withTransaction(deps.db, async (client) => {
      const created = await createReport(client, {
        id: reportId,
        userId,
        status: REPORT_STATUS.PARSING,
        fileKey,
        fileMime: detected.mime,
        originalFilename: file.filename,
      });
      await enqueueJob(client, reportId, JOB_TYPE.PARSE);
      return created;
    });
    return { id: report.id, status: report.status };
  } catch (error) {
    // Don't leave an orphaned medical file behind if the database write failed.
    await deps.storage.remove([fileKey]).catch((cleanupError: unknown) => {
      deps.log.error({ err: cleanupError, reportId }, 'Cleanup of orphaned upload failed');
    });
    throw error;
  }
}

/**
 * Lists the user's reports, newest first.
 * @param deps - Service dependencies
 * @param userId - The user
 * @returns Report summaries
 */
export async function listReports(deps: ServiceDeps, userId: string): Promise<ReportListItem[]> {
  return listReportRows(deps.db, userId);
}

/**
 * Loads a report with its tests and explanations, for polling and display.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @returns The report, tests and explanations
 * @throws {AppError} 404 when missing or not owned
 */
export async function getReport(deps: ServiceDeps, userId: string, reportId: string): Promise<ReportDetail> {
  const report = await requireOwnedReport(deps, userId, reportId);
  const [tests, explanations] = await Promise.all([
    listTestResults(deps.db, reportId),
    listExplanations(deps.db, reportId),
  ]);
  return { report: toPublicReport(report), tests, explanations };
}

/**
 * Opens the original file for the review screen.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @returns The file stream and its stored MIME type
 * @throws {AppError} 404 when missing or not owned; 502 when storage fails
 */
export async function getReportFile(
  deps: ServiceDeps,
  userId: string,
  reportId: string,
): Promise<{ stream: Readable; mime: string }> {
  const report = await requireOwnedReport(deps, userId, reportId);
  try {
    return { stream: await deps.storage.get(report.fileKey), mime: report.fileMime };
  } catch (error) {
    deps.log.error({ err: error, reportId }, 'File read from storage failed');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODE.STORAGE_ERROR, 'We could not load your file. Please try again.');
  }
}

/**
 * Decides, for each submitted row, whether the user kept it as read or changed it.
 * @param input - Rows from the review form, in display order
 * @param existing - Rows currently stored
 * @returns Rows for the repository to write
 */
function classifyRows(input: TestInput[], existing: TestResult[]): (KeptRow | EditedRow)[] {
  const byId = new Map(existing.map((row) => [row.id, row]));
  return input.map((row, position) => {
    const current = row.id ? byId.get(row.id) : undefined;
    const unchanged =
      current !== undefined &&
      current.name === row.name &&
      current.value === row.value &&
      current.unit === row.unit &&
      current.referenceRange === row.referenceRange;
    if (current && unchanged) return { kind: 'kept', id: current.id, position };
    return { kind: 'edited', id: current?.id ?? null, position, ...row };
  });
}

/**
 * Replaces a report's tests with the user's corrected list. Only allowed while the report
 * is waiting for review. Changed and added rows are marked user_edited.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @param tests - The full corrected list, in display order
 * @returns The saved tests
 * @throws {AppError} 404 when not owned; 409 when the report is not in needs_review
 */
export async function replaceTests(
  deps: ServiceDeps,
  userId: string,
  reportId: string,
  tests: TestInput[],
): Promise<TestResult[]> {
  return withTransaction(deps.db, async (client) => {
    const report = await findOwnedReport(client, userId, reportId, true);
    if (!report) throw reportNotFound();
    if (report.status !== REPORT_STATUS.NEEDS_REVIEW) {
      throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODE.REPORT_NOT_EDITABLE, 'This report can no longer be edited.');
    }
    const existing = await listTestResults(client, reportId);
    await replaceTestResults(client, reportId, classifyRows(tests, existing));
    return listTestResults(client, reportId);
  });
}

/**
 * Locks the reviewed values and queues the explanation, in one transaction.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @returns The report id and its new status
 * @throws {AppError} 404 when not owned; 409 when not in needs_review; 422 when it has no tests
 */
export async function confirmReport(deps: ServiceDeps, userId: string, reportId: string): Promise<ReportStatusResult> {
  return withTransaction(deps.db, async (client) => {
    const report = await findOwnedReport(client, userId, reportId, true);
    if (!report) throw reportNotFound();
    if (report.status !== REPORT_STATUS.NEEDS_REVIEW) {
      throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODE.REPORT_NOT_EDITABLE, 'This report has already been confirmed.');
    }
    const tests = await listTestResults(client, reportId);
    if (tests.length === 0) {
      throw new AppError(HTTP_STATUS.UNPROCESSABLE, ERROR_CODE.NO_TESTS, 'Add at least one test before confirming.');
    }
    const updated = await setReportStatus(client, reportId, REPORT_STATUS.EXPLAINING);
    await deleteExplanations(client, reportId);
    await enqueueJob(client, reportId, JOB_TYPE.EXPLAIN);
    return { id: updated.id, status: updated.status };
  });
}

/**
 * Sends a failed report back to the step that failed.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @returns The report id and its new status
 * @throws {AppError} 404 when not owned; 409 when the report has not failed
 */
export async function retryReport(deps: ServiceDeps, userId: string, reportId: string): Promise<ReportStatusResult> {
  return withTransaction(deps.db, async (client) => {
    const report = await findOwnedReport(client, userId, reportId, true);
    if (!report) throw reportNotFound();
    if (report.status !== REPORT_STATUS.FAILED || !report.failedStep) {
      throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODE.REPORT_NOT_RETRYABLE, 'Only a failed report can be retried.');
    }
    const updated = await setReportStatus(client, reportId, RETRY_TARGET[report.failedStep]);
    await enqueueJob(client, reportId, report.failedStep);
    return { id: updated.id, status: updated.status };
  });
}

/**
 * Deletes a report's file, then the report (which cascades to its results, explanations
 * and jobs). If the file can't be deleted, the report is kept so the user can retry.
 * @param deps - Service dependencies
 * @param userId - The requesting user
 * @param reportId - The report id
 * @throws {AppError} 404 when not owned; 502 when the file could not be deleted
 */
export async function deleteReport(deps: ServiceDeps, userId: string, reportId: string): Promise<void> {
  const report = await requireOwnedReport(deps, userId, reportId);
  await removeFiles(deps, [report.fileKey]);
  await deleteReportRow(deps.db, reportId);
}
