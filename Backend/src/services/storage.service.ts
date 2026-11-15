import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';

const JSON_INDENT = 2;

/** The JSON documents kept for each report, by file-name suffix. */
export const REPORT_DOCUMENT = Object.freeze({
  EXTRACTED: '.json',
  EXPLANATION: '.explanation.json',
  CHAT: '.chat.json',
});

type ReportDocument = (typeof REPORT_DOCUMENT)[keyof typeof REPORT_DOCUMENT];

/**
 * Builds where one of a report's JSON documents lives. Local files for now; when the
 * documents move to S3/LocalStack, only this file needs to change.
 * @param id - Report id (a UUID)
 * @param document - Which document
 * @returns File path
 */
const documentPath = (id: string, document: ReportDocument) => path.join(config.uploadDir, `${id}${document}`);

/**
 * Reads one of a report's JSON documents.
 * @param id - Report id (already validated as a UUID)
 * @param document - Which document
 * @returns Its contents, or null if it does not exist
 * @throws When it exists but cannot be read or parsed
 */
export async function readReportDocument<T>(id: string, document: ReportDocument): Promise<T | null> {
  try {
    return JSON.parse(await readFile(documentPath(id, document), 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Writes one of a report's JSON documents, replacing any previous version.
 * @param id - Report id (a UUID)
 * @param document - Which document
 * @param value - Contents to store
 * @returns Where it was written
 */
export async function writeReportDocument(id: string, document: ReportDocument, value: unknown): Promise<string> {
  const filePath = documentPath(id, document);
  await writeFile(filePath, JSON.stringify(value, null, JSON_INDENT));
  return filePath;
}
