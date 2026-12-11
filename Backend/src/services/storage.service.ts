import { config } from '../config/index.js';
import { ACCEPTED_FILE_TYPES } from '../constants/index.js';
import { createLocalStore } from './storage/localStore.js';
import type { ObjectStore } from './storage/objectStore.js';
import { createS3Store } from './storage/s3Store.js';

const JSON_INDENT = 2;
const JSON_CONTENT_TYPE = 'application/json';
/** Every report object lives under this key prefix. */
const KEY_PREFIX = 'reports/';

/** The JSON documents kept for each report, by key suffix. */
export const REPORT_DOCUMENT = Object.freeze({
  EXTRACTED: '.json',
  EXPLANATION: '.explanation.json',
  CHAT: '.chat.json',
  /** Where the extraction job stands (processing / failed / done), so every server instance agrees. */
  EXTRACTION_STATUS: '.extraction-status.json',
  /** Where the explanation job stands. */
  EXPLANATION_STATUS: '.explanation-status.json',
});

type ReportDocument = (typeof REPORT_DOCUMENT)[keyof typeof REPORT_DOCUMENT];

/** The store chosen by STORAGE_DRIVER: S3 (LocalStack / AWS) or a local folder. */
const store: ObjectStore =
  config.storage.driver === 's3' ? createS3Store(config.storage) : createLocalStore(config.uploadDir);

/**
 * Builds the key of one of a report's objects. The id is always a server-made UUID,
 * never the user's file name.
 * @param id - Report id
 * @param suffix - File extension or document suffix
 */
const reportKey = (id: string, suffix: string) => `${KEY_PREFIX}${id}${suffix}`;

/**
 * Saves an uploaded report file.
 * @param id - Report id (a UUID)
 * @param extension - Its accepted extension, e.g. ".pdf"
 * @param file - File contents
 * @param mimeType - Its checked MIME type
 * @returns The object key (used to read it back) and where it was saved
 */
export async function saveReportFile(id: string, extension: string, file: Buffer, mimeType: string): Promise<{ key: string; location: string }> {
  const key = reportKey(id, extension);
  return { key, location: await store.put(key, file, mimeType) };
}

/**
 * Reads an uploaded report file back.
 * @param key - Key returned by saveReportFile
 * @returns File contents
 * @throws {Error} When the file does not exist
 */
export async function readReportFile(key: string): Promise<Buffer> {
  const file = await store.get(key);
  if (!file) throw new Error(`Stored report file is missing: ${key}`);
  return file;
}

/**
 * Checks whether a report file was uploaded, whatever its accepted extension.
 * @param id - Report id (already validated as a UUID)
 * @returns True if the uploaded file is stored
 */
export async function reportFileExists(id: string): Promise<boolean> {
  for (const { extension } of Object.values(ACCEPTED_FILE_TYPES)) {
    if (await store.exists(reportKey(id, extension))) return true;
  }
  return false;
}

/**
 * Reads one of a report's JSON documents.
 * @param id - Report id (already validated as a UUID)
 * @param document - Which document
 * @returns Its contents, or null if it does not exist
 * @throws When it exists but cannot be read or parsed
 */
export async function readReportDocument<T>(id: string, document: ReportDocument): Promise<T | null> {
  const body = await store.get(reportKey(id, document));
  return body ? (JSON.parse(body.toString('utf8')) as T) : null;
}

/**
 * Writes one of a report's JSON documents, replacing any previous version.
 * @param id - Report id (a UUID)
 * @param document - Which document
 * @param value - Contents to store
 * @returns Where it was written
 */
export async function writeReportDocument(id: string, document: ReportDocument, value: unknown): Promise<string> {
  return store.put(reportKey(id, document), JSON.stringify(value, null, JSON_INDENT), JSON_CONTENT_TYPE);
}
