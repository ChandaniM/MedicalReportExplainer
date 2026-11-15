import 'dotenv/config';
import { z } from 'zod';

/**
 * Treats an empty env value (e.g. `GEMINI_MODEL=`) as unset, so the default applies.
 * @param schema - Schema for the value when it is set
 * @returns Schema that maps "" to undefined before validating
 */
function emptyAsUndefined<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema);
}

/** Schema describing every environment variable the API needs. */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required (get one at https://aistudio.google.com/apikey)'),
  GEMINI_MODEL: emptyAsUndefined(z.string().min(1).default('gemini-flash-lite-latest')),
  GEMINI_API_BASE_URL: emptyAsUndefined(z.url().default('https://generativelanguage.googleapis.com/v1beta')),
  GEMINI_TIMEOUT_MS: emptyAsUndefined(z.coerce.number().int().positive().default(90_000)),
  GEMINI_MAX_OUTPUT_TOKENS: emptyAsUndefined(z.coerce.number().int().positive().default(8192)),
  // "minimal" keeps thinking (and its tokens) near zero; extraction does not need reasoning.
  GEMINI_THINKING_LEVEL: emptyAsUndefined(z.enum(['minimal', 'low', 'medium', 'high']).default('minimal')),
  GEMINI_RETRY_DELAY_MS: emptyAsUndefined(z.coerce.number().int().positive().default(1000)),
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
  gemini: Object.freeze({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    baseUrl: env.GEMINI_API_BASE_URL,
    timeoutMs: env.GEMINI_TIMEOUT_MS,
    maxOutputTokens: env.GEMINI_MAX_OUTPUT_TOKENS,
    thinkingLevel: env.GEMINI_THINKING_LEVEL,
    retryDelayMs: env.GEMINI_RETRY_DELAY_MS,
  }),
});
