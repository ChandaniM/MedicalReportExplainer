/** All route paths in one place; never type paths inline. */
export const ROUTES = {
  UPLOAD: '/',
  REVIEW: '/review',
  RESULTS: '/results',
} as const;

/** Paths of the backend API, relative to the configured base URL. */
export const API_PATHS = {
  REPORTS: '/reports',
  report: (reportId: string) => `/reports/${encodeURIComponent(reportId)}`,
  analysis: (reportId: string) => `/reports/${encodeURIComponent(reportId)}/analysis`,
  chat: (reportId: string) => `/reports/${encodeURIComponent(reportId)}/chat`,
} as const;
