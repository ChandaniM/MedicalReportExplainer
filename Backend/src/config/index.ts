import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

/** Schema describing every environment variable the API needs. */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  PYTHON_BIN: z.string().min(1).default('../Procession_script/.venv/bin/python'),
  PARSER_SCRIPT_PATH: z.string().min(1).default('../Procession_script/parse_report.py'),
  PARSER_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast: never start the server with missing or invalid config.
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

const env = parsed.data;
const BYTES_PER_MB = 1024 * 1024;

/** Single, frozen source of runtime configuration. */
export const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  port: env.PORT,
  corsOrigins: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
  uploadDir: env.UPLOAD_DIR,
  maxFileSizeMb: env.MAX_FILE_SIZE_MB,
  maxFileSizeBytes: Math.floor(env.MAX_FILE_SIZE_MB * BYTES_PER_MB),
  rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
  rateLimitMax: env.RATE_LIMIT_MAX,
  pythonBin: path.resolve(env.PYTHON_BIN),
  parserScriptPath: path.resolve(env.PARSER_SCRIPT_PATH),
  parserTimeoutMs: env.PARSER_TIMEOUT_MS,
});
