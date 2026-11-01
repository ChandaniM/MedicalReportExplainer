const DEFAULT_REQUEST_TIMEOUT_MS = 60000;

/** Single source of frontend configuration, read from public env variables. */
export const config = Object.freeze({
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? '',
  useMockApi: process.env.NEXT_PUBLIC_USE_MOCK_API === 'true',
  requestTimeoutMs: Number(process.env.NEXT_PUBLIC_REQUEST_TIMEOUT_MS ?? DEFAULT_REQUEST_TIMEOUT_MS),
});

if (!config.useMockApi && !config.apiBaseUrl) {
  // Fail fast so a missing env var is obvious during development.
  throw new Error('NEXT_PUBLIC_API_BASE_URL is not set');
}
