import type { FastifyReply } from 'fastify';

import { HTTP_STATUS } from '../constants/index.js';

/**
 * Sends the standard success envelope.
 * @param reply - The reply
 * @param data - The payload
 * @param status - HTTP status; defaults to 200
 */
export function ok<T>(reply: FastifyReply, data: T, status: number = HTTP_STATUS.OK): FastifyReply {
  return reply.status(status).send({ success: true, data });
}
