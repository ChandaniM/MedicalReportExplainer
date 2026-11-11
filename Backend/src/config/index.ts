import { z } from 'zod';

const BYTES_PER_MB = 1024 * 1024;
const MIN_JWT_SECRET_LENGTH = 32;

/** Every environment variable the API reads, validated once at startup. */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  MIGRATIONS_DIR: z.string().default('../db/migrations'),
  JWT_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  // Empty means real AWS S3; set it for LocalStack or another S3-compatible store.
  S3_ENDPOINT: z.preprocess((value) => (value === '' ? undefined : value), z.url().optional()),
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
  UPLOADS_PER_HOUR: z.coerce.number().int().positive().default(10),
  LOGIN_ATTEMPTS_PER_MINUTE: z.coerce.number().int().positive().default(5),
  SIGNUPS_PER_HOUR: z.coerce.number().int().positive().default(20),
  GLOBAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
});

export type Config = z.infer<typeof envSchema> & { MAX_UPLOAD_BYTES: number; CORS_ORIGINS: string[] };

/**
 * Parses and validates environment variables.
 * @param env - The environment to read; defaults to process.env
 * @returns A frozen config object
 * @throws {Error} Listing every missing or invalid variable, so startup fails fast
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return Object.freeze({
    ...parsed.data,
    MAX_UPLOAD_BYTES: parsed.data.MAX_UPLOAD_MB * BYTES_PER_MB,
    CORS_ORIGINS: parsed.data.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
  });
}
