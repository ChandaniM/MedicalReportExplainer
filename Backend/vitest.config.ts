import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      STORAGE_DRIVER: 'local',
      UPLOAD_DIR: 'tmp-test-uploads',
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: 'test-model',
      GEMINI_RETRY_DELAY_MS: '1',
      // One app serves the whole reports suite, which makes more than the default 100 requests.
      RATE_LIMIT_MAX: '1000',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
      // Fast hashes keep the many sign-ups in the tests quick.
      BCRYPT_ROUNDS: '4',
      AUTH_RATE_LIMIT_MAX: '1000',
    },
  },
});
