const BYTES_PER_MB = 1024 * 1024;

/**
 * Reads a numeric env variable, falling back to a default when it is missing or invalid.
 * @param value - Raw string from `import.meta.env`
 * @param fallback - Value used when `value` is not a positive number
 * @returns The parsed positive number
 */
function toPositiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Single source of frontend configuration, read from Vite env variables. */
export const config = Object.freeze({
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL,
  requestTimeoutMs: toPositiveNumber(import.meta.env.VITE_REQUEST_TIMEOUT_MS, 60_000),
  maxFileSizeMb: toPositiveNumber(import.meta.env.VITE_MAX_FILE_SIZE_MB, 10),
  pollIntervalMs: toPositiveNumber(import.meta.env.VITE_POLL_INTERVAL_MS, 1_500),
  pollTimeoutMs: toPositiveNumber(import.meta.env.VITE_POLL_TIMEOUT_MS, 120_000),
  maxFileSizeBytes: toPositiveNumber(import.meta.env.VITE_MAX_FILE_SIZE_MB, 10) * BYTES_PER_MB,
});

if (!config.apiBaseUrl) {
  // Fail fast so a missing env var is obvious during development.
  throw new Error('VITE_API_BASE_URL is not set. Copy .env.example to .env.');
}
