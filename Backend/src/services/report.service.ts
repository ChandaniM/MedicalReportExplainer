import { randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { ACCEPTED_FILE_TYPES, ERROR_CODES, HTTP_STATUS, INVALID_FILE_TYPE_MESSAGE, REPORT_STATUS } from '../constants/index.js';
import type { ExtractedReport, ReportData, ReportResult, UploadedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { extractReportFile, readExtractedReport, writeExtractedReport } from './extraction.service.js';
import { GeminiError } from './gemini/geminiClient.js';

/**
 * Ids of reports whose extraction failed. Kept in memory for now (lost on restart);
 * it moves to the job store when the JSON moves to S3.
 */
const failedReportIds = new Set<string>();

/**
 * Runs Gemini extraction in the background and logs whether the JSON was created.
 * Never throws: the upload has already been answered, so failures only go to the log.
 * Report contents (patient details, results) are never logged, only counts and paths.
 * @param filePath - Where the report file is stored
 * @param report - Metadata of the stored report
 */
async function extractInBackground(filePath: string, report: UploadedReport): Promise<void> {
  try {
    const { jsonPath, extracted } = await extractReportFile(filePath, report);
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
    failedReportIds.add(report.id);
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
 * Validates and stores the uploaded report on disk under a random id, then starts Gemini
 * extraction in the background (it writes a JSON file next to the report when done).
 * Returns without waiting for Gemini. The original filename is never used as a path.
 * @param file - File parsed from the multipart request, if any
 * @returns Metadata for the stored report
 * @throws {AppError} 400 if no file was sent, 415 if the content is not a real PDF, JPG, or PNG
 */
export async function saveReport(file: IncomingFile | undefined): Promise<UploadedReport> {
  if (!file) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.NO_FILE, 'Choose a file to upload');
  }

  const type = ACCEPTED_FILE_TYPES[file.mimeType];
  if (!type || !file.buffer.subarray(0, type.signature.length).equals(type.signature)) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ERROR_CODES.INVALID_FILE_TYPE, INVALID_FILE_TYPE_MESSAGE);
  }

  const id = randomUUID();
  const filePath = path.join(config.uploadDir, `${id}${type.extension}`);
  await mkdir(config.uploadDir, { recursive: true });
  await writeFile(filePath, file.buffer);

  const report: UploadedReport = {
    id,
    originalName: file.originalName,
    sizeBytes: file.buffer.length,
    mimeType: file.mimeType,
    uploadedAt: new Date().toISOString(),
  };

  // Not awaited on purpose: the client gets its answer now; Gemini finishes in the background.
  void extractInBackground(filePath, report);
  return report;
}

/**
 * Checks whether a stored report file exists, whatever its accepted extension.
 * @param id - Report id (already validated as a UUID)
 * @returns True if the uploaded file is on disk
 */
async function reportFileExists(id: string): Promise<boolean> {
  for (const { extension } of Object.values(ACCEPTED_FILE_TYPES)) {
    try {
      await access(path.join(config.uploadDir, `${id}${extension}`));
      return true;
    } catch {
      // Not this extension; try the next one.
    }
  }
  return false;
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
  if (failedReportIds.has(id)) return { id, status: REPORT_STATUS.FAILED };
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
  if (failedReportIds.has(id) || (await reportFileExists(id))) {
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
