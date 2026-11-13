import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config/index.js';
import {
  ACCEPTED_FILE_TYPES,
  ERROR_CODES,
  HTTP_STATUS,
  INVALID_FILE_TYPE_MESSAGE,
  UPLOAD_FIELD_NAME,
} from '../constants/index.js';
import { AppError } from '../utils/AppError.js';

/**
 * Rejects a file whose declared type is not accepted before it is buffered.
 * The service checks the real file bytes afterwards, because the declared type can be faked.
 * @param _req - Express request (unused)
 * @param file - Incoming file metadata
 * @param cb - Multer callback: accept, or reject with an error
 */
function acceptedTypeFilter(_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback): void {
  if (!(file.mimetype in ACCEPTED_FILE_TYPES)) {
    cb(new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ERROR_CODES.INVALID_FILE_TYPE, INVALID_FILE_TYPE_MESSAGE));
    return;
  }
  cb(null, true);
}

/** Multer instance: one file, kept in memory, with the size limit from config. */
const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxFileSizeBytes, files: 1 },
  fileFilter: acceptedTypeFilter,
}).single(UPLOAD_FIELD_NAME);

/**
 * Converts Multer's own errors into AppErrors with clear codes and messages.
 * @param err - Error thrown by Multer
 * @returns An AppError the global error handler understands, or the original error
 */
function toAppError(err: unknown): unknown {
  if (!(err instanceof multer.MulterError)) return err;
  if (err.code === 'LIMIT_FILE_SIZE') {
    return new AppError(HTTP_STATUS.PAYLOAD_TOO_LARGE, ERROR_CODES.FILE_TOO_LARGE, `File must be ${config.maxFileSizeMb} MB or smaller`);
  }
  return new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, `Send one file in the "${UPLOAD_FIELD_NAME}" field`);
}

/**
 * Parses a multipart upload into `req.file`, mapping limit errors to clean API errors.
 * @param req - Express request
 * @param res - Express response
 * @param next - Called with no args on success, or with an AppError
 */
export function uploadReportFile(req: Request, res: Response, next: NextFunction): void {
  multerUpload(req, res, (err: unknown) => next(err ? toAppError(err) : undefined));
}
