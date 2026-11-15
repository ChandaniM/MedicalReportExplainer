/** API endpoint paths, relative to `config.apiBaseUrl`. */
export const API_ENDPOINTS = Object.freeze({
  UPLOAD_REPORTS: '/reports/upload',
  REPORT: (id: string) => `/reports/${encodeURIComponent(id)}`,
  EXPLAIN: (id: string) => `/reports/${encodeURIComponent(id)}/explain`,
  EXPLANATION: (id: string) => `/reports/${encodeURIComponent(id)}/explanation`,
});

/** Where a report is in the extraction process. Mirrors the backend REPORT_STATUS. */
export const REPORT_STATUS = Object.freeze({
  PROCESSING: 'processing',
  DONE: 'done',
  FAILED: 'failed',
} as const);

/** TanStack Query cache keys. */
export const REPORT_QUERY_KEY = 'report';
export const EXPLANATION_QUERY_KEY = 'explanation';

/** Whether a test result is in range. Mirrors the backend TEST_STATUS. */
export const TEST_STATUS = Object.freeze({
  NORMAL: 'normal',
  HIGH: 'high',
  LOW: 'low',
  ABNORMAL: 'abnormal',
  UNKNOWN: 'unknown',
} as const);

/** Diet choices for food suggestions. */
export const DIET = Object.freeze({
  VEGETARIAN: 'vegetarian',
  NON_VEGETARIAN: 'nonVegetarian',
} as const);

/** Content type of JSON request bodies. */
export const JSON_CONTENT_TYPE = 'application/json';

/** Multipart field name the backend expects for the report file. */
export const UPLOAD_FIELD_NAME = 'file';

/** File types the app accepts (MIME type -> extensions). */
export const ACCEPTED_FILE_TYPES = Object.freeze({
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
} as const);

/** Value for the file input's `accept` attribute. */
export const ACCEPT_ATTRIBUTE = Object.entries(ACCEPTED_FILE_TYPES)
  .flatMap(([mime, exts]) => [mime, ...exts])
  .join(',');

/** Error code used when the request never got a server response. */
export const NETWORK_ERROR_CODE = 'NETWORK_ERROR';
