import path from 'node:path';

import pg from 'pg';

import { runMigrations } from '../src/db/migrate.js';

/**
 * Creates the test database if needed and applies migrations once before all tests.
 * Vitest's `test.env` isn't applied to globalSetup, so the URL is rebuilt the same way.
 */
export default async function setup(): Promise<void> {
  try {
    process.loadEnvFile('../.env');
  } catch {
    // No root .env: rely on TEST_DATABASE_URL.
  }
  const url =
    process.env.TEST_DATABASE_URL ??
    `postgres://${process.env.POSTGRES_USER ?? 'medreport'}:${process.env.POSTGRES_PASSWORD ?? ''}@localhost:5433/medreport_test`;
  const target = new URL(url);
  const dbName = target.pathname.slice(1);

  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const pool = new pg.Pool({ connectionString: url });
  await runMigrations(pool, path.resolve('../db/migrations'));
  await pool.end();
}
