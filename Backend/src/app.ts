import { randomUUID } from 'node:crypto';

import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';

import type { Config } from './config/index.js';
import { ERROR_CODE, HTTP_STATUS, ONE_MINUTE } from './constants/index.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRoutes } from './routes/auth.routes.js';
import { reportRoutes } from './routes/report.routes.js';
import { createTokenSigner } from './services/security.js';
import type { FileStorage } from './services/storage/storage.js';
import { AppError } from './utils/AppError.js';

export const API_PREFIX = '/api/v1';
const REQUEST_ID_HEADER = 'x-request-id';
const MAX_JSON_BODY_BYTES = 256 * 1024;
const MAX_MULTIPART_FIELDS = 5;
const MAX_MULTIPART_FIELD_BYTES = 1024;

export interface AppDeps {
  config: Config;
  db: pg.Pool;
  storage: FileStorage;
}

/**
 * Builds the API: security headers, CORS allowlist, rate limits, multipart uploads,
 * request ids, routes and central error handling. Does not listen or migrate.
 * @param deps - Config, database pool and file storage
 * @returns The Fastify instance, ready to `listen` or `inject`
 */
export async function buildApp({ config, db, storage }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // Health data and secrets never reach logs: no bodies are logged, and these headers are hidden.
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    bodyLimit: MAX_JSON_BODY_BYTES,
  });

  const tokens = createTokenSigner(config.JWT_SECRET, config.JWT_EXPIRES_IN);
  const deps = { config, db, storage, tokens, log: app.log };
  const authenticate = createAuthenticate(tokens);

  app.addHook('onSend', async (request, reply) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
  });

  await app.register(helmet);
  await app.register(cors, { origin: config.CORS_ORIGINS, methods: ['GET', 'POST', 'PUT', 'DELETE'] });
  await app.register(rateLimit, {
    max: config.GLOBAL_RATE_LIMIT_PER_MINUTE,
    timeWindow: ONE_MINUTE,
    errorResponseBuilder: () =>
      new AppError(HTTP_STATUS.TOO_MANY_REQUESTS, ERROR_CODE.RATE_LIMITED, 'Too many requests. Please wait and try again.'),
  });
  await app.register(multipart, {
    limits: {
      fileSize: config.MAX_UPLOAD_BYTES,
      files: 1,
      fields: MAX_MULTIPART_FIELDS,
      fieldSize: MAX_MULTIPART_FIELD_BYTES,
    },
  });

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  app.get('/health', async () => ({ success: true, data: { ok: true } }));

  await app.register(
    async (api) => {
      await authRoutes(api, deps, authenticate);
      await reportRoutes(api, deps, authenticate);
    },
    { prefix: API_PREFIX },
  );

  return app;
}
