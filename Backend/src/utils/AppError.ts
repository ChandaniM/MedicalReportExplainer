/** Operational error carrying an HTTP status and a stable machine-readable code. */
export class AppError extends Error {
  /**
   * @param status - HTTP status code to send
   * @param code - Stable error code, e.g. "INVALID_FILE_TYPE"
   * @param message - Human-readable message safe to show the user
   */
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
