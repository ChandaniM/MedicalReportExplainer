import type { CookieOptions, Request, Response } from 'express';
import { config } from '../config/index.js';
import { AUTH, ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import { createSessionToken, login, sessionMaxAgeMs, signup } from '../services/auth.service.js';
import type { PublicUser } from '../types/user.js';
import { AppError } from '../utils/AppError.js';
import { credentialsSchema, type Credentials } from '../validators/auth.validator.js';

/**
 * Cookie settings for the login session: httpOnly (page scripts cannot read it), Secure over
 * HTTPS, and SameSite=Lax so other sites cannot send it with a form post.
 * @returns The options
 */
function sessionCookieOptions(): CookieOptions {
  return { httpOnly: true, secure: config.auth.cookieSecure, sameSite: 'lax', path: '/' };
}

/**
 * Validates the email and password in the body.
 * @param body - Request body
 * @returns The credentials (email lower-cased)
 * @throws {AppError} 400 with the first problem
 */
function parseCredentials(body: unknown): Credentials {
  const parsed = credentialsSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid email or password');
  }
  return parsed.data;
}

/**
 * Sets the session cookie and answers with the user.
 * @param res - Express response
 * @param status - HTTP status to answer with
 * @param user - The logged-in user
 */
async function startSession(res: Response, status: number, user: PublicUser): Promise<void> {
  res.cookie(AUTH.SESSION_COOKIE, await createSessionToken(user), { ...sessionCookieOptions(), maxAge: sessionMaxAgeMs() });
  res.status(status).json({ success: true, data: { user } });
}

/**
 * POST /api/v1/auth/signup - creates an account and logs it in.
 * @param req - Request with `{ email, password }`
 * @param res - Responds 201 with `{ success: true, data: { user } }` and the session cookie
 * @throws {AppError} 400 for an invalid email or password, 409 when the email is taken
 */
export async function signupUser(req: Request, res: Response): Promise<void> {
  await startSession(res, HTTP_STATUS.CREATED, await signup(parseCredentials(req.body)));
}

/**
 * POST /api/v1/auth/login - logs in with email and password.
 * @param req - Request with `{ email, password }`
 * @param res - Responds 200 with `{ success: true, data: { user } }` and the session cookie
 * @throws {AppError} 400 for an invalid body, 401 for a wrong email or password
 */
export async function loginUser(req: Request, res: Response): Promise<void> {
  await startSession(res, HTTP_STATUS.OK, await login(parseCredentials(req.body)));
}

/**
 * POST /api/v1/auth/logout - ends the session by clearing the cookie.
 * @param _req - Request (unused)
 * @param res - Responds 200 with `{ success: true, data: null }`
 */
export async function logoutUser(_req: Request, res: Response): Promise<void> {
  res.clearCookie(AUTH.SESSION_COOKIE, sessionCookieOptions());
  res.status(HTTP_STATUS.OK).json({ success: true, data: null });
}

/**
 * GET /api/v1/auth/me - the logged-in user.
 * @param req - Request; requireAuth has set `req.user`
 * @param res - Responds 200 with `{ success: true, data: { user } }`
 */
export async function currentUser(req: Request, res: Response): Promise<void> {
  res.status(HTTP_STATUS.OK).json({ success: true, data: { user: req.user } });
}
