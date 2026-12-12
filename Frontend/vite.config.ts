/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
    env: {
      VITE_API_BASE_URL: 'http://api.test/api/v1',
      VITE_MAX_FILE_SIZE_MB: '1',
      VITE_POLL_INTERVAL_MS: '10',
      VITE_POLL_TIMEOUT_MS: '1500',
    },
  },
});
