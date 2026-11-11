import { ERROR_CODE, HTTP_STATUS } from '../constants/index.js';
import { listFileKeysForUser } from '../repositories/report.repository.js';
import { createUser, deleteUser, findUserByEmail, findUserById } from '../repositories/user.repository.js';
import type { PublicUser, Sex } from '../types/models.js';
import { AppError } from '../utils/AppError.js';
import type { ServiceDeps } from './deps.js';
import { hashPassword, verifyPassword } from './security.js';
import { removeFiles } from './storage/removeFiles.js';

// Compared against when the email is unknown, so login takes the same time either way.
const DUMMY_HASH = '$2b$12$6983MoOLiDyaN5GBkSCVSeLRghxWkOs2q2TLsQ.D9wVeO/pkI8Jg.';

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  sex?: Sex | null;
  dateOfBirth?: string | null;
}

export interface AuthResult {
  token: string;
  user: PublicUser;
}

/**
 * Creates an account. Consent is enforced by the validator; the row stores consent_at.
 * @param deps - Service dependencies
 * @param input - Validated signup fields
 * @returns A login token and the new user
 * @throws {AppError} 409 EMAIL_TAKEN when the email is registered
 */
export async function signup(deps: ServiceDeps, input: SignupInput): Promise<AuthResult> {
  const user = await createUser(deps.db, {
    email: input.email.toLowerCase(),
    passwordHash: await hashPassword(input.password),
    name: input.name,
    sex: input.sex ?? null,
    dateOfBirth: input.dateOfBirth ?? null,
  });
  if (!user) throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODE.EMAIL_TAKEN, 'An account with this email already exists.');
  return { token: deps.tokens.sign(user.id), user };
}

/**
 * Checks an email and password.
 * @param deps - Service dependencies
 * @param email - Email as typed
 * @param password - Password as typed
 * @returns A login token and the user
 * @throws {AppError} 401 INVALID_CREDENTIALS without saying which part was wrong
 */
export async function login(deps: ServiceDeps, email: string, password: string): Promise<AuthResult> {
  const found = await findUserByEmail(deps.db, email.toLowerCase());
  const matches = await verifyPassword(password, found?.passwordHash ?? DUMMY_HASH);
  if (!found || !matches) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODE.INVALID_CREDENTIALS, 'Email or password is incorrect.');
  }
  const { passwordHash: _omit, ...user } = found;
  return { token: deps.tokens.sign(user.id), user };
}

/**
 * Loads the signed-in user's profile.
 * @param deps - Service dependencies
 * @param userId - From the verified token
 * @returns The user
 * @throws {AppError} 401 when the account no longer exists
 */
export async function getMe(deps: ServiceDeps, userId: string): Promise<PublicUser> {
  const user = await findUserById(deps.db, userId);
  if (!user) throw new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODE.UNAUTHORIZED, 'Please sign in again.');
  return user;
}

/**
 * Deletes the account: every stored file first, then the user row, which cascades to
 * reports, results, explanations and jobs. If file deletion fails nothing is removed,
 * so the user can safely try again.
 * @param deps - Service dependencies
 * @param userId - From the verified token
 * @throws {AppError} 502 STORAGE_ERROR when files could not be deleted
 */
export async function deleteAccount(deps: ServiceDeps, userId: string): Promise<void> {
  const keys = await listFileKeysForUser(deps.db, userId);
  await removeFiles(deps, keys);
  await deleteUser(deps.db, userId);
}
