import { API_ENDPOINTS, HTTP_UNAUTHORIZED, JSON_CONTENT_TYPE } from '../constants/api';
import type { Credentials, User } from '../types/auth';
import { ApiError, request } from './apiClient';

/**
 * Sends email and password to a login endpoint as JSON.
 * @param path - Sign-up or login endpoint
 * @param credentials - Email and password (already validated)
 * @returns The logged-in user; the backend sets the session cookie
 * @throws {ApiError} When the details are wrong or taken, or the backend is unreachable
 */
async function sendCredentials(path: string, credentials: Credentials): Promise<User> {
  const data = await request<{ user: User }>(path, {
    method: 'POST',
    headers: { 'Content-Type': JSON_CONTENT_TYPE },
    body: JSON.stringify(credentials),
  });
  return data.user;
}

/**
 * Creates an account and logs it in.
 * @param credentials - Email and password
 * @returns The new user
 * @throws {ApiError} 409 when the email is taken, 400 for invalid details
 */
export async function signup(credentials: Credentials): Promise<User> {
  return sendCredentials(API_ENDPOINTS.SIGNUP, credentials);
}

/**
 * Logs in.
 * @param credentials - Email and password
 * @returns The user
 * @throws {ApiError} 401 for a wrong email or password
 */
export async function login(credentials: Credentials): Promise<User> {
  return sendCredentials(API_ENDPOINTS.LOGIN, credentials);
}

/**
 * Logs out (the backend clears the session cookie).
 * @throws {ApiError} When the backend is unreachable
 */
export async function logout(): Promise<void> {
  await request<null>(API_ENDPOINTS.LOGOUT, { method: 'POST' });
}

/**
 * Asks who is logged in.
 * @returns The user, or null when nobody is logged in (or the session expired)
 * @throws {ApiError} For any other failure, e.g. the backend is unreachable
 */
export async function getCurrentUser(): Promise<User | null> {
  try {
    return (await request<{ user: User }>(API_ENDPOINTS.ME)).user;
  } catch (err) {
    if (err instanceof ApiError && err.status === HTTP_UNAUTHORIZED) return null;
    throw err;
  }
}
