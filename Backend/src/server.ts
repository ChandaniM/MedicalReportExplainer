import path from 'node:path';

import { buildApp } from './app.js';
import { loadConfig } from './config/index.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { createS3Storage } from './services/storage/s3Storage.js';

/**
 * Starts the API: load config, apply migrations, listen, and shut down cleanly on
 * SIGTERM/SIGINT (stop taking requests, finish in-flight ones, close the pool).
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const db = createPool(config.DATABASE_URL);
  const app = await buildApp({ config, db, storage: createS3Storage(config) });

  const applied = await runMigrations(db, path.resolve(config.MIGRATIONS_DIR));
  app.log.info({ applied }, 'Migrations up to date');

  await app.listen({ port: config.PORT, host: config.HOST });

  /** Closes the server and the pool, then exits. */
  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Shutting down');
    await app.close();
    await db.end();
    process.exit(0);
  };
  process.once('SIGTERM', (signal) => void shutdown(signal));
  process.once('SIGINT', (signal) => void shutdown(signal));
}

main().catch((error: unknown) => {
  // The logger may not exist yet (bad config), so this is the one place we write to stderr directly.
  process.stderr.write(`API failed to start: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
