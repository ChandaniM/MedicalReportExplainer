import { config } from '../config';
import { NETWORK_ERROR_CODE } from '../constants/api';
import { MESSAGES } from '../constants/messages';

/** Normalized error thrown by the API client. */
export class ApiError extends Error {
  /**
   * @param status - HTTP status, or 0 when no response was received
   * @param code - Stable error code from the backend
   * @param message - Message safe to show the user
   */
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Standard backend envelope: `{ success, data }` or `{ success, error }`. */
interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

/**
 * Sends a request to the backend with a timeout and error normalization.
 * No Content-Type is set, so the browser adds the multipart boundary for FormData bodies.
 * @param path - Path relative to the API base URL
 * @param options - Standard fetch options
 * @returns The `data` field of the response envelope
 * @throws {ApiError} When the response is not OK, the request times out, or the network fails
 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);

  try {
    // credentials: send the httpOnly login cookie with every call.
    const res = await fetch(`${config.apiBaseUrl}${path}`, { ...options, credentials: 'include', signal: controller.signal });

    let body: ApiEnvelope<T> = { success: false };
    try {
      body = (await res.json()) as ApiEnvelope<T>;
    } catch {
      // Non-JSON response; handled by the status check below.
    }

    if (!res.ok || !body.success) {
      throw new ApiError(res.status, body.error?.code ?? 'UNKNOWN', body.error?.message ?? `Request failed (${res.status})`);
    }
    return body.data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, NETWORK_ERROR_CODE, MESSAGES.ERROR_NETWORK);
  } finally {
    clearTimeout(timer);
  }
}
