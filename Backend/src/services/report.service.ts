import { randomUUID } from 'node:crypto';
import { ACCEPTED_FILE_TYPES, ERROR_CODES, HTTP_STATUS, INVALID_FILE_TYPE_MESSAGE, REPORT_STATUS } from '../constants/index.js';
import type { ExtractedReport, ReportData, ReportResult, UploadedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { extractReportFile, readExtractedReport, writeExtractedReport } from './extraction.service.js';
import { GeminiError } from './gemini/geminiClient.js';
import { JOB_KIND, markJobFinished, markJobProcessing, readJobStatus } from './jobs/jobStatus.js';
import type { ReportOwner } from '../types/user.js';
import { readReportDocument, REPORT_DOCUMENT, reportFileExists, saveReportFile, writeReportDocument } from './storage.service.js';

/**
 * Runs Gemini extraction in the background and logs whether the JSON was created.
 * Never throws: the upload has already been answered, so failures only go to the log.
 * Report contents (patient details, results) are never logged, only counts and paths.
 * @param fileKey - Storage key of the report file
 * @param report - Metadata of the stored report
 */
async function extractInBackground(fileKey: string, report: UploadedReport): Promise<void> {
  try {
    const { jsonPath, extracted } = await extractReportFile(fileKey, report);
    await markJobFinished(report.id, JOB_KIND.EXTRACTION, REPORT_STATUS.DONE);
    console.log(
      JSON.stringify({
        level: 'info',
        message: 'Gemini returned JSON, saved',
        reportId: report.id,
        jsonPath,
        testsFound: extracted.data.tests.length,
        ...extracted.usage,
      }),
    );
  } catch (err) {
    await markJobFinished(report.id, JOB_KIND.EXTRACTION, REPORT_STATUS.FAILED).catch(() => undefined);
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Gemini extraction failed, no JSON saved',
        reportId: report.id,
        geminiStatus: err instanceof GeminiError ? err.status : undefined,
        cause: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

/** Minimal file shape the service needs; keeps it independent of Express/Multer. */
export interface IncomingFile {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Validates and stores the uploaded report (S3 or local folder) under a random id, then starts
 * Gemini extraction in the background (it stores the JSON next to the report when done).
 * Returns without waiting for Gemini. The original filename is never used as a path.
 * @param file - File parsed from the multipart request, if any
 * @param ownerId - The logged-in user; only they may open the report
 * @returns Metadata for the stored report
 * @throws {AppError} 400 if no file was sent, 415 if the content is not a real PDF, JPG, or PNG
 */
export async function saveReport(file: IncomingFile | undefined, ownerId: string): Promise<UploadedReport> {
  if (!file) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.NO_FILE, 'Choose a file to upload');
  }

  const type = ACCEPTED_FILE_TYPES[file.mimeType];
  if (!type || !file.buffer.subarray(0, type.signature.length).equals(type.signature)) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ERROR_CODES.INVALID_FILE_TYPE, INVALID_FILE_TYPE_MESSAGE);
  }

  const id = randomUUID();
  const { key } = await saveReportFile(id, type.extension, file.buffer, file.mimeType);
  // Written before anything else can read the report, so it is never without an owner.
  await writeReportDocument(id, REPORT_DOCUMENT.OWNER, { userId: ownerId } satisfies ReportOwner);

  const report: UploadedReport = {
    id,
    originalName: file.originalName,
    sizeBytes: file.buffer.length,
    mimeType: file.mimeType,
    uploadedAt: new Date().toISOString(),
  };

  // The client gets its answer now; Gemini finishes in the background, in this process.
  // The job stores its own status, so a restarted server still knows where it stands.
  await markJobProcessing(id, JOB_KIND.EXTRACTION);
  void extractInBackground(key, report);
  return report;
}

/**
 * Returns the extracted JSON of a report once Gemini is done, otherwise its status.
 * @param id - Report id (already validated as a UUID)
 * @returns `done` with the JSON, `failed`, or `processing`
 * @throws {AppError} 404 if no report with this id was uploaded
 */
export async function getReportResult(id: string): Promise<ReportResult> {
  const report = await readExtractedReport(id);
  if (report) return { id, status: REPORT_STATUS.DONE, report };
  if ((await readJobStatus(id, JOB_KIND.EXTRACTION)) === REPORT_STATUS.FAILED) return { id, status: REPORT_STATUS.FAILED };
  if (await reportFileExists(id)) return { id, status: REPORT_STATUS.PROCESSING };
  throw new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Report not found');
}

/**
 * Reads a report's extracted JSON, for steps that need it to exist (saving, explaining).
 * @param id - Report id (already validated as a UUID)
 * @returns The extracted report
 * @throws {AppError} 404 if the report does not exist, 409 if it is still being read or failed
 */
export async function getExtractedReportOrThrow(id: string): Promise<ExtractedReport> {
  const report = await readExtractedReport(id);
  if (report) return report;
  if (await reportFileExists(id)) {
    throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.REPORT_NOT_READY, 'This report has not been read yet');
  }
  throw new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Report not found');
}

/**
 * Saves the user's edits over the extracted data of a report.
 * @param id - Report id (already validated as a UUID)
 * @param data - Edited report data (already validated)
 * @returns The saved report
 * @throws {AppError} 404 if the report does not exist, 409 if it is still being read or failed
 */
export async function saveReportData(id: string, data: ReportData): Promise<ReportResult> {
  const current = await getExtractedReportOrThrow(id);
  const report = { ...current, data, editedAt: new Date().toISOString() };
  await writeExtractedReport(report);
  return { id, status: REPORT_STATUS.DONE, report };
}

/**
 * Tells whether a user may open a report: only the user who uploaded it.
 * @param id - Report id (already validated as a UUID)
 * @param userId - The logged-in user
 * @returns True for the owner; false for anyone else, and for a report that does not exist
 */
export async function isReportOwner(id: string, userId: string): Promise<boolean> {
  const owner = await readReportDocument<ReportOwner>(id, REPORT_DOCUMENT.OWNER);
  return owner?.userId === userId;
}
