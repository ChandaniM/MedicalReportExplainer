import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

import { ERROR_CODE, HTTP_STATUS, type ErrorCode } from '../constants/index.js';
import { AppError } from '../utils/AppError.js';

const CLIENT_ERROR_MIN = 400;
const SERVER_ERROR_MIN = 500;
const NOT_ACCEPTABLE = 406;

/** Safe codes and messages for framework errors, keyed by HTTP status. */
const FRAMEWORK_ERRORS: Record<number, { code: ErrorCode; message: string }> = {
  [HTTP_STATUS.PAYLOAD_TOO_LARGE]: { code: ERROR_CODE.FILE_TOO_LARGE, message: 'The file is too large.' },
  [HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE]: { code: ERROR_CODE.UNSUPPORTED_FILE, message: 'This content type is not supported.' },
  [NOT_ACCEPTABLE]: { code: ERROR_CODE.FILE_REQUIRED, message: 'Send the report as a multipart file upload.' },
  [HTTP_STATUS.TOO_MANY_REQUESTS]: { code: ERROR_CODE.RATE_LIMITED, message: 'Too many requests. Please wait and try again.' },
};

/**
 * Sends the standard error envelope.
 * @param reply - The reply
 * @param status - HTTP status
 * @param code - Stable error code
 * @param message - Safe message
 * @param details - Optional field details
 */
function sendError(reply: FastifyReply, status: number, code: ErrorCode, message: string, details?: unknown): void {
  void reply.status(status).send({ success: false, error: { code, message, ...(details ? { details } : {}) } });
}

/**
 * Global error handler. Expected errors keep their status and message; anything
 * unexpected is logged and returned as a generic 500, never with a stack or SQL detail.
 * @param error - What was thrown
 * @param request - The request (its logger carries the request id)
 * @param reply - The reply
 */
export function errorHandler(error: FastifyError | AppError | Error, request: FastifyRequest, reply: FastifyReply): void {
  if (error instanceof AppError) {
    sendError(reply, error.status, error.code, error.message, error.details);
    return;
  }

  const status = 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : HTTP_STATUS.INTERNAL;
  if (status >= CLIENT_ERROR_MIN && status < SERVER_ERROR_MIN) {
    const known = FRAMEWORK_ERRORS[status];
    if (known) {
      sendError(reply, status, known.code, known.message);
    } else {
      sendError(reply, HTTP_STATUS.BAD_REQUEST, ERROR_CODE.VALIDATION_ERROR, 'The request could not be understood.');
    }
    return;
  }

  request.log.error({ err: error }, 'Unhandled error');
  sendError(reply, HTTP_STATUS.INTERNAL, ERROR_CODE.INTERNAL_ERROR, 'Something went wrong. Please try again.');
}

/**
 * 404 for unknown routes, in the standard envelope.
 * @param _request - The request
 * @param reply - The reply
 */
export function notFoundHandler(_request: FastifyRequest, reply: FastifyReply): void {
  sendError(reply, HTTP_STATUS.NOT_FOUND, ERROR_CODE.NOT_FOUND, 'Not found.');
}
