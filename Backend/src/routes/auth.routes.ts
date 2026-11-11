import type { FastifyInstance, onRequestHookHandler } from 'fastify';

import { ONE_HOUR, ONE_MINUTE } from '../constants/index.js';
import { createAuthController } from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import type { ServiceDeps } from '../services/deps.js';
import { loginBody, signupBody, type LoginBody, type SignupBody } from '../validators/auth.validator.js';

/**
 * Registers /auth and /me routes. Routes only map URL + hooks to controllers.
 * @param app - The Fastify instance (already prefixed)
 * @param deps - Service dependencies
 * @param authenticate - The token-checking hook
 */
export async function authRoutes(app: FastifyInstance, deps: ServiceDeps, authenticate: onRequestHookHandler): Promise<void> {
  const controller = createAuthController(deps);
  const loginLimit = { rateLimit: { max: deps.config.LOGIN_ATTEMPTS_PER_MINUTE, timeWindow: ONE_MINUTE } };
  const signupLimit = { rateLimit: { max: deps.config.SIGNUPS_PER_HOUR, timeWindow: ONE_HOUR } };

  app.post<{ Body: SignupBody }>('/auth/signup', { config: signupLimit, preHandler: validate({ body: signupBody }) }, controller.signup);
  app.post<{ Body: LoginBody }>('/auth/login', { config: loginLimit, preHandler: validate({ body: loginBody }) }, controller.login);
  app.get('/me', { onRequest: authenticate }, controller.me);
  app.delete('/me', { onRequest: authenticate }, controller.deleteMe);
}
