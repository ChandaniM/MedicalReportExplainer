import { existsSync } from 'node:fs';

import { defineConfig } from 'vitest/config';

const ROOT_ENV = '../.env';
// Tests reuse the docker-compose Postgres (host port 5433) with a separate database.
if (existsSync(ROOT_ENV)) process.loadEnvFile(ROOT_ENV);
const pgUser = process.env.POSTGRES_USER ?? 'medreport';
const pgPassword = process.env.POSTGRES_PASSWORD ?? '';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['tests/globalSetup.ts'],
    // Integration tests share one test database, so files run one at a time.
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? `postgres://${pgUser}:${pgPassword}@localhost:5433/medreport_test`,
      MIGRATIONS_DIR: '../db/migrations',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
      S3_BUCKET: 'test-bucket',
      S3_ACCESS_KEY: 'test',
      S3_SECRET_KEY: 'test',
      S3_ENDPOINT: '',
      LOG_LEVEL: 'silent',
    },
  },
});
