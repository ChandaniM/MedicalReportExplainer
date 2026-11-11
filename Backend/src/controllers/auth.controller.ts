import type { FastifyReply, FastifyRequest } from 'fastify';
import { HTTP_STATUS } from '../constants/index.js';
import * as authService from '../services/auth.service.js';
import type { ServiceDeps } from '../services/deps.js';
import { ok } from '../utils/respond.js';
import type { LoginBody, SignupBody } from '../validators/auth.validator.js';

type SignupRequest = FastifyRequest<{ Body: SignupBody }>;
type LoginRequest = FastifyRequest<{ Body: LoginBody }>;

/**
 * Builds the auth and account handlers.
 * @param deps - Service dependencies
 * @returns Route handlers
 */
export function createAuthController(deps: ServiceDeps) {
  return {
    /** POST /auth/signup - create an account and sign in. */
    async signup(request: SignupRequest, reply: FastifyReply) {
      return ok(reply, await authService.signup(deps, request.body), HTTP_STATUS.CREATED);
    },

    /** POST /auth/login - exchange email and password for a token. */
    async login(request: LoginRequest, reply: FastifyReply) {
      return ok(reply, await authService.login(deps, request.body.email, request.body.password));
    },

    /** GET /me - the signed-in user's profile. */
    async me(request: FastifyRequest, reply: FastifyReply) {
      return ok(reply, await authService.getMe(deps, request.userId));
    },

    /** DELETE /me - delete the account, every report and every file. */
    async deleteMe(request: FastifyRequest, reply: FastifyReply) {
      await authService.deleteAccount(deps, request.userId);
      return reply.status(HTTP_STATUS.NO_CONTENT).send();
    },
  };
}
