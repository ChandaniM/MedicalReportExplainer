import { describe, expect, it } from 'vitest';

import { loadConfig } from '../../src/config/index.js';

const VALID = {
  DATABASE_URL: 'postgres://x',
  JWT_SECRET: 'x'.repeat(32),
  S3_BUCKET: 'b',
  S3_ACCESS_KEY: 'a',
  S3_SECRET_KEY: 's',
};

describe('loadConfig', () => {
  it('fails fast and names every missing variable', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL.*JWT_SECRET|JWT_SECRET.*DATABASE_URL/s);
  });

  it('rejects a short JWT secret', () => {
    expect(() => loadConfig({ ...VALID, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('applies defaults and derives values', () => {
    const config = loadConfig({ ...VALID, CORS_ORIGIN: 'http://a.test, http://b.test', S3_ENDPOINT: '' });
    expect(config.MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
    expect(config.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(config.S3_ENDPOINT).toBeUndefined();
    expect(config.S3_FORCE_PATH_STYLE).toBe(false);
  });
});
