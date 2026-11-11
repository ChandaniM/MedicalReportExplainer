import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type pg from 'pg';

import { withTransaction } from './pool.js';

// Any constant works; it only has to be the same for every API instance.
const MIGRATION_LOCK_KEY = 4_201_337;

/**
 * Applies every numbered .sql file in the migrations folder that has not run yet, in
 * name order, each in its own transaction. An advisory lock stops two API instances
 * from migrating at the same time.
 * @param pool - The connection pool
 * @param migrationsDir - Folder holding files such as 001_init.sql
 * @returns The names of the files applied in this run
 */
export async function runMigrations(pool: pg.Pool, migrationsDir: string): Promise<string[]> {
  const lockClient = await pool.connect();
  try {
    await lockClient.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await lockClient.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const { rows } = await lockClient.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));
    const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();

    const applied: string[] = [];
    for (const file of files.filter((name) => !done.has(name))) {
      const sql = await readFile(path.join(migrationsDir, file), 'utf8');
      await withTransaction(pool, async (client) => {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      });
      applied.push(file);
    }
    return applied;
  } finally {
    await lockClient.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    lockClient.release();
  }
}
