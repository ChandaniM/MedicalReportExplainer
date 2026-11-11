import type { ErrorCode } from '../constants/index.js';

/** An expected error with an HTTP status and a stable code. Its message is safe to show users. */
export class AppError extends Error {
  /**
   * @param status - HTTP status code
   * @param code - Stable machine-readable error code
   * @param message - Message that is safe to return to the client
   * @param details - Optional extra detail, such as field-level validation issues
   */
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
