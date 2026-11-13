import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * Gives every request a unique id and echoes it in the response header for log tracing.
 * @param req - Express request; `req.id` is set here
 * @param res - Express response
 * @param next - Passes control to the next middleware
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  req.id = randomUUID();
  res.setHeader(REQUEST_ID_HEADER, req.id);
  next();
}
