/** Report lifecycle, shared with the worker through the database. */
export const REPORT_STATUS = Object.freeze({
  PARSING: 'parsing',
  NEEDS_REVIEW: 'needs_review',
  EXPLAINING: 'explaining',
  EXPLAINED: 'explained',
  FAILED: 'failed',
} as const);
export type ReportStatus = (typeof REPORT_STATUS)[keyof typeof REPORT_STATUS];

/** Job types the worker knows how to run. */
export const JOB_TYPE = Object.freeze({ PARSE: 'parse', EXPLAIN: 'explain' } as const);
export type JobType = (typeof JOB_TYPE)[keyof typeof JOB_TYPE];

/** Which job each failed step goes back to on retry, and the status it returns to. */
export const RETRY_TARGET: Readonly<Record<JobType, ReportStatus>> = Object.freeze({
  parse: REPORT_STATUS.PARSING,
  explain: REPORT_STATUS.EXPLAINING,
});

export const SEX_VALUES = ['male', 'female', 'other'] as const;

/** Upload types we accept, keyed by the type detected from the file's first bytes. */
export const ALLOWED_UPLOADS: Readonly<Record<string, string>> = Object.freeze({
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});

export const HTTP_STATUS = Object.freeze({
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  UNPROCESSABLE: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL: 500,
  BAD_GATEWAY: 502,
} as const);

/** Stable machine-readable error codes returned to clients. */
export const ERROR_CODE = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  NOT_FOUND: 'NOT_FOUND',
  REPORT_NOT_EDITABLE: 'REPORT_NOT_EDITABLE',
  REPORT_NOT_RETRYABLE: 'REPORT_NOT_RETRYABLE',
  NO_TESTS: 'NO_TESTS',
  FILE_REQUIRED: 'FILE_REQUIRED',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  UNSUPPORTED_FILE: 'UNSUPPORTED_FILE',
  STORAGE_ERROR: 'STORAGE_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const);
export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE];

export const BCRYPT_COST = 12;
export const MAX_TESTS_PER_REPORT = 200;
export const ONE_HOUR = '1 hour';
export const ONE_MINUTE = '1 minute';
