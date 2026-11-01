import { config } from '@/config';
import { MESSAGES } from '@/constants/messages';

const HTTP_NO_CONTENT = 204;
const NETWORK_ERROR_STATUS = 0;

interface ApiEnvelope {
  data?: unknown;
  error?: { code?: string; message?: string };
}

/** Normalized error thrown by the API client. */
export class ApiError extends Error {
  /**
   * @param status - HTTP status, or 0 when no response arrived
   * @param code - Stable machine-readable error code
   * @param message - Message that is safe to show the user
   */
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Reads a response body as JSON, tolerating empty or non-JSON bodies.
 * @param res - The fetch response
 * @returns The parsed envelope, or an empty object if it cannot be parsed
 */
async function readEnvelope(res: Response): Promise<ApiEnvelope> {
  try {
    return (await res.json()) as ApiEnvelope;
  } catch {
    return {};
  }
}

/**
 * Sends a request to the backend with a timeout and error normalization.
 * @param path - Path relative to the API base URL
 * @param options - Standard fetch options; a FormData body is sent as multipart
 * @returns The `data` field of the response envelope
 * @throws {ApiError} When the response is not OK or the request fails or times out
 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  const isMultipart = options.body instanceof FormData;

  try {
    const res = await fetch(`${config.apiBaseUrl}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        // The browser sets the multipart Content-Type, including its boundary.
        ...(isMultipart ? {} : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
    });

    if (res.status === HTTP_NO_CONTENT) return undefined as T;

    const body = await readEnvelope(res);
    if (!res.ok) {
      throw new ApiError(res.status, body.error?.code ?? 'UNKNOWN', body.error?.message ?? MESSAGES.GENERIC_ERROR);
    }
    return body.data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (controller.signal.aborted) {
      throw new ApiError(NETWORK_ERROR_STATUS, 'TIMEOUT', 'This is taking too long. Please try again.');
    }
    throw new ApiError(NETWORK_ERROR_STATUS, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Picks a message that is safe to show the user for any thrown value.
 * @param err - The caught error
 * @returns The API error message, or a generic fallback
 */
export function getErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : MESSAGES.GENERIC_ERROR;
}
