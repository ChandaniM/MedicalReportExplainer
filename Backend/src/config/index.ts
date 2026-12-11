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
  // Where reports and their JSON are kept: "s3" = S3 bucket (LocalStack locally, real S3 when deployed),
  // "local" = the UPLOAD_DIR folder (used by the tests).
  STORAGE_DRIVER: emptyAsUndefined(z.enum(['s3', 'local']).default('s3')),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  S3_BUCKET: emptyAsUndefined(z.string().min(3).default('medical-reports')),
  S3_REGION: emptyAsUndefined(z.string().min(1).default('ap-south-1')),
  // LocalStack: http://localhost:4566. Empty = real AWS S3.
  S3_ENDPOINT: emptyAsUndefined(z.url().optional()),
  // LocalStack needs path-style URLs (http://localhost:4566/bucket/key).
  S3_FORCE_PATH_STYLE: emptyAsUndefined(z.stringbool().default(false)),
  // Empty = the AWS default credentials (e.g. the server's IAM role). LocalStack accepts "test"/"test".
  S3_ACCESS_KEY_ID: emptyAsUndefined(z.string().min(1).optional()),
  S3_SECRET_ACCESS_KEY: emptyAsUndefined(z.string().min(1).optional()),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  // Number of proxies in front of the API whose X-Forwarded-For can be trusted for the client IP
  // (rate limiting). 0 locally; 1 behind a Lambda Function URL or one load balancer.
  TRUST_PROXY_HOPS: emptyAsUndefined(z.coerce.number().int().min(0).default(0)),
  // How Gemini work (extraction, explanation) runs after the API has answered:
  // "in-process" = in this Node process (local server), "lambda" = a separate async run of this
  // Lambda function, because a Lambda is frozen as soon as it has answered.
  BACKGROUND_JOBS: emptyAsUndefined(z.enum(['in-process', 'lambda']).default('in-process')),
  // A job still "processing" after this long is reported as failed (the run crashed or timed out),
  // so the user can try again instead of waiting forever.
  JOB_STALE_AFTER_MS: emptyAsUndefined(z.coerce.number().int().positive().default(10 * 60 * 1000)),
  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required (get one at https://aistudio.google.com/apikey)'),
  GEMINI_MODEL: emptyAsUndefined(z.string().min(1).default('gemini-flash-lite-latest')),
  GEMINI_API_BASE_URL: emptyAsUndefined(z.url().default('https://generativelanguage.googleapis.com/v1beta')),
  GEMINI_TIMEOUT_MS: emptyAsUndefined(z.coerce.number().int().positive().default(90_000)),
  GEMINI_MAX_OUTPUT_TOKENS: emptyAsUndefined(z.coerce.number().int().positive().default(8192)),
  // "minimal" keeps thinking (and its tokens) near zero; extraction does not need reasoning.
  GEMINI_THINKING_LEVEL: emptyAsUndefined(z.enum(['minimal', 'low', 'medium', 'high']).default('minimal')),
  GEMINI_RETRY_DELAY_MS: emptyAsUndefined(z.coerce.number().int().positive().default(1000)),
  // Vector database (Qdrant) for the RAG knowledge library. Start it with: docker compose up -d qdrant
  QDRANT_URL: emptyAsUndefined(z.url().default('http://localhost:6333')),
  // Empty for local Qdrant; required for Qdrant Cloud or a secured server.
  QDRANT_API_KEY: emptyAsUndefined(z.string().min(1).optional()),
  QDRANT_COLLECTION: emptyAsUndefined(z.string().min(1).default('medical_knowledge')),
  // Who turns text into embeddings for the knowledge library:
  // "ollama" = free model on this machine (docker compose up -d ollama), "gemini" = Gemini API (daily limit on the free tier).
  EMBEDDING_PROVIDER: emptyAsUndefined(z.enum(['ollama', 'gemini']).default('ollama')),
  OLLAMA_URL: emptyAsUndefined(z.url().default('http://localhost:11434')),
  OLLAMA_EMBEDDING_MODEL: emptyAsUndefined(z.string().min(1).default('nomic-embed-text')),
  GEMINI_EMBEDDING_MODEL: emptyAsUndefined(z.string().min(1).default('gemini-embedding-001')),
  // Lowest search score (0-1) for a library passage to count as a match for a test or question.
  // Below it, the app says it has no trusted information instead of explaining.
  RAG_MIN_SCORE: emptyAsUndefined(z.coerce.number().min(0).max(1).default(0.6)),
  // Size of each embedding (nomic-embed-text makes 768; Gemini supports 768, 1536 or 3072).
  EMBEDDING_DIMENSIONS: emptyAsUndefined(z.coerce.number().int().positive().default(768)),
  // Knowledge ingest worker: pulls "new page" messages that S3 sends to this SQS queue when the
  // kb-refresh Lambda saves a MedlinePlus page, then embeds and stores the page. Empty = worker off.
  KB_INGEST_QUEUE_URL: emptyAsUndefined(z.url().optional()),
  // Bucket and folder the Lambda saves pages to (only these are accepted), and their AWS region.
  KB_BUCKET: emptyAsUndefined(z.string().min(3).default('medical-knowledge-278777648900')),
  KB_PREFIX: emptyAsUndefined(z.string().min(1).default('knowledge/medlineplus/')),
  KB_AWS_REGION: emptyAsUndefined(z.string().min(1).default('ap-southeast-2')),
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
  storage: Object.freeze({
    driver: env.STORAGE_DRIVER,
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  }),
  maxFileSizeMb: env.MAX_FILE_SIZE_MB,
  maxFileSizeBytes: Math.floor(env.MAX_FILE_SIZE_MB * BYTES_PER_MB),
  rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
  rateLimitMax: env.RATE_LIMIT_MAX,
  trustProxyHops: env.TRUST_PROXY_HOPS,
  backgroundJobs: Object.freeze({
    mode: env.BACKGROUND_JOBS,
    staleAfterMs: env.JOB_STALE_AFTER_MS,
    // Set by the Lambda runtime; the function invokes itself by this name.
    functionName: process.env.AWS_LAMBDA_FUNCTION_NAME,
  }),
  gemini: Object.freeze({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    baseUrl: env.GEMINI_API_BASE_URL,
    timeoutMs: env.GEMINI_TIMEOUT_MS,
    maxOutputTokens: env.GEMINI_MAX_OUTPUT_TOKENS,
    thinkingLevel: env.GEMINI_THINKING_LEVEL,
    retryDelayMs: env.GEMINI_RETRY_DELAY_MS,
  }),
  qdrant: Object.freeze({
    url: env.QDRANT_URL,
    apiKey: env.QDRANT_API_KEY,
    collection: env.QDRANT_COLLECTION,
    embeddingDimensions: env.EMBEDDING_DIMENSIONS,
    minScore: env.RAG_MIN_SCORE,
  }),
  embedding: Object.freeze({
    provider: env.EMBEDDING_PROVIDER,
    ollamaUrl: env.OLLAMA_URL,
    ollamaModel: env.OLLAMA_EMBEDDING_MODEL,
    geminiModel: env.GEMINI_EMBEDDING_MODEL,
  }),
  knowledgeIngest: Object.freeze({
    queueUrl: env.KB_INGEST_QUEUE_URL,
    bucket: env.KB_BUCKET,
    prefix: env.KB_PREFIX.endsWith('/') ? env.KB_PREFIX : `${env.KB_PREFIX}/`,
    region: env.KB_AWS_REGION,
  }),
});
