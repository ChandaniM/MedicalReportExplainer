import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { jwtVerify, SignJWT } from 'jose';
import { config } from '../config/index.js';
import { AUTH_MESSAGES, ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import type { PublicUser, StoredUser } from '../types/user.js';
import { AppError } from '../utils/AppError.js';
import type { Credentials } from '../validators/auth.validator.js';
import { createUserDocument, readUserDocument } from './storage.service.js';

const JWT_ALGORITHM = 'HS256';
const SECONDS_PER_HOUR = 3600;
const secretKey = new TextEncoder().encode(config.auth.jwtSecret);

/**
 * Hash compared against when the email has no account, so a wrong email takes as long as a wrong
 * password and accounts cannot be found by timing.
 */
const DUMMY_HASH = bcrypt.hashSync('no-account-with-this-email', config.auth.bcryptRounds);

/**
 * The storage key for an email: its SHA-256, so object keys never contain the email.
 * @param email - Already lower-cased email
 * @returns Hex hash
 */
function emailKey(email: string): string {
  return createHash('sha256').update(email).digest('hex');
}

/**
 * The part of a stored user that may be shared.
 * @param user - Stored user
 * @returns Id and email
 */
const toPublicUser = ({ id, email }: StoredUser): PublicUser => ({ id, email });

/**
 * Creates an account. The password is hashed with bcrypt; it is never stored or logged.
 * @param credentials - Validated email (lower-cased) and password
 * @returns The new user
 * @throws {AppError} 409 when an account with this email already exists
 */
export async function signup({ email, password }: Credentials): Promise<PublicUser> {
  const user: StoredUser = {
    id: randomUUID(),
    email,
    passwordHash: await bcrypt.hash(password, config.auth.bcryptRounds),
    createdAt: new Date().toISOString(),
  };
  if (!(await createUserDocument(emailKey(email), user))) {
    throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.EMAIL_TAKEN, AUTH_MESSAGES.EMAIL_TAKEN);
  }
  return toPublicUser(user);
}

/**
 * Checks an email and password.
 * @param credentials - Validated email (lower-cased) and password
 * @returns The user
 * @throws {AppError} 401 with the same message for a wrong email and a wrong password
 */
export async function login({ email, password }: Credentials): Promise<PublicUser> {
  const user = await readUserDocument<StoredUser>(emailKey(email));
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.INVALID_LOGIN, AUTH_MESSAGES.INVALID_LOGIN);
  }
  return toPublicUser(user);
}

/**
 * Makes a signed session token for the login cookie.
 * @param user - The logged-in user
 * @returns A JWT that expires after SESSION_TTL_HOURS
 */
export async function createSessionToken(user: PublicUser): Promise<string> {
  return new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: JWT_ALGORITHM })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${config.auth.sessionTtlHours}h`)
    .sign(secretKey);
}

/** How long the session cookie lives, in milliseconds (same as the token). */
export const sessionMaxAgeMs = (): number => config.auth.sessionTtlHours * SECONDS_PER_HOUR * 1000;

/**
 * Reads a session token.
 * @param token - Value of the session cookie
 * @returns The user, or null when the token is missing, forged or expired
 */
export async function verifySessionToken(token: string | undefined): Promise<PublicUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey, { algorithms: [JWT_ALGORITHM] });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') return null;
    return { id: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}
