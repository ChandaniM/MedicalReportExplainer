const BYTES_PER_MB = 1024 * 1024;

export const MAX_UPLOAD_MB = 10;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * BYTES_PER_MB;

export const PDF_MIME_TYPE = 'application/pdf';

/** File types the backend can read. Must match the backend's upload validator. */
export const ALLOWED_UPLOAD_TYPES: readonly string[] = [PDF_MIME_TYPE, 'image/jpeg', 'image/png'];

export const MAX_TEST_NAME_LENGTH = 100;
export const MAX_TEST_VALUE_LENGTH = 50;
export const MAX_TEST_UNIT_LENGTH = 30;
export const MAX_REFERENCE_RANGE_LENGTH = 60;

export const MAX_CHAT_MESSAGE_LENGTH = 1000;
/** Number of earlier chat messages sent with each question. */
export const MAX_CHAT_HISTORY_MESSAGES = 20;
