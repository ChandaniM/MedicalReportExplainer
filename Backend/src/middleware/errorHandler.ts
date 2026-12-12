import type { NextFunction, Request, Response } from 'express';
import { config } from '../config/index.js';
import { ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import { AppError } from '../utils/AppError.js';

/**
 * Catches requests that matched no route and forwards a 404 AppError.
 * @param _req - Express request (unused)
 * @param _res - Express response (unused)
 * @param next - Receives the 404 error
 */
export function notFound(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Route not found'));
}

/**
 * Global error handler: logs the error and returns the standard error JSON shape.
 * Hides internal details of unexpected errors in production.
 * @param err - Any thrown error
 * @param req - Express request (for the request id)
 * @param res - Express response
 * @param _next - Required by Express to recognise an error handler
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const isKnown = err instanceof AppError;
  const status = isKnown ? err.status : HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const code = isKnown ? err.code : ERROR_CODES.INTERNAL_ERROR;
  const message = err instanceof Error ? err.message : 'Unknown error';

  if (config.nodeEnv !== 'test') {
    console.error(
      JSON.stringify({
        level: 'error',
        requestId: req.id,
        code,
        message,
        cause: err instanceof Error && err.cause instanceof Error ? err.cause.message : undefined,
        stack: config.isProduction || !(err instanceof Error) ? undefined : err.stack,
      }),
    );
  }

  res.status(status).json({
    success: false,
    error: { code, message: !isKnown && config.isProduction ? 'Something went wrong' : message },
  });
}
