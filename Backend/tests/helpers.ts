import type { FastifyInstance } from 'fastify';
import type pg from 'pg';

import { API_PREFIX, buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/index.js';
import { createPool } from '../src/db/pool.js';
import { createMemoryStorage, type MemoryStorage } from '../src/services/storage/memoryStorage.js';

export interface TestContext {
  app: FastifyInstance;
  db: pg.Pool;
  storage: MemoryStorage;
}

/**
 * Builds the app against the test database with in-memory file storage.
 * @param overrides - Extra env values, e.g. lower rate limits
 * @returns The app, pool and storage
 */
export async function createTestContext(overrides: Record<string, string> = {}): Promise<TestContext> {
  const config = loadConfig({ ...process.env, SIGNUPS_PER_HOUR: '1000', ...overrides });
  const db = createPool(config.DATABASE_URL);
  const storage = createMemoryStorage();
  const app = await buildApp({ config, db, storage });
  return { app, db, storage };
}

/**
 * Empties every table between tests.
 * @param db - The pool
 */
export async function resetDatabase(db: pg.Pool): Promise<void> {
  await db.query('TRUNCATE ai_calls, jobs, explanations, test_results, reports, kb_entries, users CASCADE');
}

/**
 * Prefixes a path with the API version.
 * @param route - e.g. /reports
 * @returns The full path
 */
export const api = (route: string): string => `${API_PREFIX}${route}`;

let userCounter = 0;

/**
 * Signs up a fresh user.
 * @param app - The app
 * @returns The token, user id and auth header
 */
export async function signUp(app: FastifyInstance): Promise<{ token: string; userId: string; auth: { authorization: string } }> {
  userCounter += 1;
  const res = await app.inject({
    method: 'POST',
    url: api('/auth/signup'),
    payload: { email: `user${userCounter}-${Date.now()}@example.com`, password: 'correct-horse', name: 'Test User', consent: true },
  });
  const { token, user } = res.json().data as { token: string; user: { id: string } };
  return { token, userId: user.id, auth: { authorization: `Bearer ${token}` } };
}

/** Smallest PDF header file-type recognises. */
export const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

/** A real 1x1 PNG. */
export const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Builds a multipart body with one file field.
 * @param bytes - File contents
 * @param filename - File name to send
 * @param contentType - The (untrusted) type the browser claims
 * @returns Payload and headers for app.inject
 */
export function multipartFile(bytes: Buffer, filename = 'report.pdf', contentType = 'application/pdf') {
  const boundary = '----medreporttestboundary';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

/**
 * Inserts test rows the way the worker would after parsing, and moves the report to needs_review.
 * @param db - The pool
 * @param reportId - The report
 * @param rows - Rows to insert
 * @returns The inserted ids, in order
 */
export async function seedParsedTests(
  db: pg.Pool,
  reportId: string,
  rows: { name: string; value: string; unit?: string; range?: string; flag?: string }[],
): Promise<string[]> {
  const ids: string[] = [];
  for (const [position, row] of rows.entries()) {
    const result = await db.query<{ id: string }>(
      `INSERT INTO test_results (report_id, position, raw_name, display_name, test_code, value_text, unit, ref_text, flag, ai_snapshot, confidence)
       VALUES ($1, $2, $3, $3, lower($3), $4, $5, $6, $7, '{"source":"ai"}', 0.95) RETURNING id`,
      [reportId, position, row.name, row.value, row.unit ?? '', row.range ?? '', row.flag ?? null],
    );
    const inserted = result.rows[0];
    if (!inserted) throw new Error('Insert returned no row');
    ids.push(inserted.id);
  }
  await db.query(`UPDATE reports SET status = 'needs_review' WHERE id = $1`, [reportId]);
  return ids;
}
