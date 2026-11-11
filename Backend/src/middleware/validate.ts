import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ZodType } from 'zod';

import { ERROR_CODE, HTTP_STATUS } from '../constants/index.js';
import { AppError } from '../utils/AppError.js';

interface RequestSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

type Part = keyof RequestSchemas;
const PARTS: Part[] = ['params', 'query', 'body'];

/**
 * Builds a preHandler that validates and replaces request parts with their parsed values,
 * so controllers only ever see clean, typed input.
 * @param schemas - zod schemas for body, params and/or query
 * @returns The preHandler hook
 * @throws {AppError} 400 VALIDATION_ERROR with per-field details
 */
export function validate(schemas: RequestSchemas) {
  return async function validateRequest(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(request[part]);
      if (!result.success) {
        const details = result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
        const message = details[0]?.message ?? 'Invalid request';
        throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODE.VALIDATION_ERROR, message, details);
      }
      (request as unknown as Record<Part, unknown>)[part] = result.data;
    }
  };
}
