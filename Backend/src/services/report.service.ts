import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { ACCEPTED_FILE_TYPES, ERROR_CODES, HTTP_STATUS, INVALID_FILE_TYPE_MESSAGE } from '../constants/index.js';
import type { UploadedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { parseReportFile } from './parser.service.js';

/** Minimal file shape the service needs; keeps it independent of Express/Multer. */
export interface IncomingFile {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Validates and stores the uploaded report on disk under a random id, then parses it
 * into a JSON file next to it. The original filename is never used as a path.
 * @param file - File parsed from the multipart request, if any
 * @returns Metadata for the stored report
 * @throws {AppError} 400 if no file was sent, 415 if the content is not a real PDF, JPG, or PNG
 * @throws {AppError} 422 if the stored file cannot be parsed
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

  try {
    await parseReportFile(filePath, report);
  } catch {
    throw new AppError(HTTP_STATUS.UNPROCESSABLE_ENTITY, ERROR_CODES.UNREADABLE_FILE, 'Could not read this file. It may be damaged.');
  }
  return report;
}
