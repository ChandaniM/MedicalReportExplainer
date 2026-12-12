import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { AUTH, AUTH_MESSAGES, ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import { verifySessionToken } from '../services/auth.service.js';
import { isReportOwner } from '../services/report.service.js';
import { AppError } from '../utils/AppError.js';
import { parseReportId } from '../validators/report.validator.js';

/**
 * Lets the request through only for a logged-in user, read from the session cookie.
 * @param req - Express request; `req.user` is set here
 * @param _res - Express response (unused)
 * @param next - Called with nothing, or with a 401 AppError
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const user = await verifySessionToken(req.cookies?.[AUTH.SESSION_COOKIE] as string | undefined);
  if (!user) {
    next(new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, AUTH_MESSAGES.NOT_LOGGED_IN));
    return;
  }
  req.user = user;
  next();
}

/**
 * Lets the request through only when the logged-in user uploaded this report. Anyone else gets
 * the same 404 as for a report that does not exist, so they cannot even learn that it exists.
 * Use after requireAuth on every route with a report id.
 * @param req - Express request with the report id in `params`
 * @param _res - Express response (unused)
 * @param next - Called with nothing, or with a 400/404 AppError
 */
export async function requireReportOwner(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const id = parseReportId(req.params);
  if (!req.user || !(await isReportOwner(id, req.user.id))) {
    next(new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Report not found'));
    return;
  }
  next();
}

/** Strict limit on sign-up and login attempts per IP, to slow down password guessing. */
export const authRateLimit = rateLimit({
  windowMs: AUTH.RATE_LIMIT_WINDOW_MS,
  limit: config.auth.rateLimitMax,
  /**
   * Answers in the standard error shape instead of plain text.
   * @param _req - Express request (unused)
   * @param res - Express response
   */
  handler: (_req, res) => {
    res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({
      success: false,
      error: { code: ERROR_CODES.RATE_LIMITED, message: AUTH_MESSAGES.TOO_MANY_ATTEMPTS },
    });
  },
});
