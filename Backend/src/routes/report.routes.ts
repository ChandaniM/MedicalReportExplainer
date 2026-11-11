import type { FastifyInstance, FastifyRequest, onRequestHookHandler } from 'fastify';

import { ONE_HOUR } from '../constants/index.js';
import { createReportController } from '../controllers/report.controller.js';
import { validate } from '../middleware/validate.js';
import type { ServiceDeps } from '../services/deps.js';
import {
  replaceTestsBody,
  reportIdParams,
  type ReplaceTestsBody,
  type ReportIdParams,
} from '../validators/report.validator.js';

type WithId = { Params: ReportIdParams };

/**
 * Registers /reports routes. Every route needs a signed-in user.
 * @param app - The Fastify instance (already prefixed)
 * @param deps - Service dependencies
 * @param authenticate - The token-checking hook
 */
export async function reportRoutes(app: FastifyInstance, deps: ServiceDeps, authenticate: onRequestHookHandler): Promise<void> {
  const controller = createReportController(deps);
  const withId = { onRequest: authenticate, preHandler: validate({ params: reportIdParams }) };
  // Per-user upload limit. It runs at preHandler, after authenticate has set userId.
  const uploadLimit = {
    rateLimit: {
      max: deps.config.UPLOADS_PER_HOUR,
      timeWindow: ONE_HOUR,
      hook: 'preHandler' as const,
      keyGenerator: (request: FastifyRequest) => `upload:${request.userId}`,
    },
  };

  app.post('/reports', { onRequest: authenticate, config: uploadLimit }, controller.upload);
  app.get('/reports', { onRequest: authenticate }, controller.list);
  app.get<WithId>('/reports/:id', withId, controller.get);
  app.get<WithId>('/reports/:id/file', withId, controller.file);
  app.put<{ Params: ReportIdParams; Body: ReplaceTestsBody }>(
    '/reports/:id/tests',
    { onRequest: authenticate, preHandler: validate({ params: reportIdParams, body: replaceTestsBody }) },
    controller.replaceTests,
  );
  app.post<WithId>('/reports/:id/confirm', withId, controller.confirm);
  app.post<WithId>('/reports/:id/retry', withId, controller.retry);
  app.delete<WithId>('/reports/:id', withId, controller.remove);
}
