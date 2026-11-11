import type { FastifyReply, FastifyRequest } from 'fastify';

import { ERROR_CODE, HTTP_STATUS } from '../constants/index.js';
import type { TokenSigner } from '../services/security.js';
import { AppError } from '../utils/AppError.js';

const BEARER_PREFIX = 'Bearer ';

/**
 * Builds the onRequest hook that requires a valid Bearer token and sets request.userId.
 * It runs before body parsing, so unauthenticated uploads are rejected without reading the file.
 * @param tokens - The JWT signer
 * @returns The hook
 * @throws {AppError} 401 UNAUTHORIZED when the token is missing, invalid or expired
 */
export function createAuthenticate(tokens: TokenSigner) {
  return async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    const header = request.headers.authorization ?? '';
    const userId = header.startsWith(BEARER_PREFIX) ? tokens.verify(header.slice(BEARER_PREFIX.length)) : null;
    if (!userId) throw new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODE.UNAUTHORIZED, 'Please sign in to continue.');
    request.userId = userId;
  };
}
