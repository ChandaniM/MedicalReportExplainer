/** HTTP status codes used by the API. */
export const HTTP_STATUS = Object.freeze({
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  INTERNAL_SERVER_ERROR: 500,
});

/** Stable, machine-readable error codes returned to clients. */
export const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NO_FILE: 'NO_FILE',
  INVALID_FILE_TYPE: 'INVALID_FILE_TYPE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

/** API route prefixes and paths. */
export const API_PATHS = Object.freeze({
  PREFIX: '/api/v1',
  HEALTH: '/health',
  REPORTS: '/reports',
  UPLOAD: '/upload',
  REPORT_BY_ID: '/:id',
});

/** Where a report is in the extraction process. */
export const REPORT_STATUS = Object.freeze({
  PROCESSING: 'processing',
  DONE: 'done',
  FAILED: 'failed',
} as const);

/** Multipart field name the client must use for the report file. */
export const UPLOAD_FIELD_NAME = 'file';

/** MIME type of PDF files. */
export const PDF_MIME_TYPE = 'application/pdf';

/** A file type the API accepts: its saved extension and the bytes every such file starts with. */
interface AcceptedFileType {
  extension: string;
  signature: Buffer;
}

/** Accepted report types by MIME type. Signatures are checked so a renamed file is rejected. */
export const ACCEPTED_FILE_TYPES: Readonly<Record<string, AcceptedFileType>> = Object.freeze({
  [PDF_MIME_TYPE]: { extension: '.pdf', signature: Buffer.from('%PDF-', 'ascii') },
  'image/jpeg': { extension: '.jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) },
  'image/png': { extension: '.png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
});

/** Message used whenever a file is not an accepted type. */
export const INVALID_FILE_TYPE_MESSAGE = 'Only PDF, JPG, or PNG files are allowed';

/** Maximum JSON body size for non-file requests. */
export const JSON_BODY_LIMIT = '100kb';
