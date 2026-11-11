import type { FastifyReply, FastifyRequest } from 'fastify';
import { ERROR_CODE, HTTP_STATUS } from '../constants/index.js';
import type { ServiceDeps } from '../services/deps.js';
import * as reportService from '../services/report.service.js';
import { AppError } from '../utils/AppError.js';
import { ok } from '../utils/respond.js';
import type { ReplaceTestsBody, ReportIdParams } from '../validators/report.validator.js';

type IdRequest = FastifyRequest<{ Params: ReportIdParams }>;
type ReplaceTestsRequest = FastifyRequest<{ Params: ReportIdParams; Body: ReplaceTestsBody }>;

/**
 * Builds the report handlers.
 * @param deps - Service dependencies
 * @returns Route handlers
 */
export function createReportController(deps: ServiceDeps) {
  return {
    /**
     * POST /reports - multipart upload with one `file` field. The size limit is enforced
     * while streaming, so an oversized file is rejected without being fully read.
     */
    async upload(request: FastifyRequest, reply: FastifyReply) {
      const file = await request.file();
      if (!file) throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODE.FILE_REQUIRED, 'Choose a report to upload.');
      const buffer = await file.toBuffer();
      const result = await reportService.uploadReport(deps, request.userId, { buffer, filename: file.filename || null });
      return ok(reply, result, HTTP_STATUS.CREATED);
    },

    /** GET /reports - the user's reports, newest first. */
    async list(request: FastifyRequest, reply: FastifyReply) {
      return ok(reply, await reportService.listReports(deps, request.userId));
    },

    /** GET /reports/:id - report, tests and explanations (polled by the web app). */
    async get(request: IdRequest, reply: FastifyReply) {
      return ok(reply, await reportService.getReport(deps, request.userId, request.params.id));
    },

    /** GET /reports/:id/file - streams the original file to its owner, never cached. */
    async file(request: IdRequest, reply: FastifyReply) {
      const { stream, mime } = await reportService.getReportFile(deps, request.userId, request.params.id);
      return reply
        .header('Content-Type', mime)
        .header('Content-Disposition', 'inline')
        .header('Cache-Control', 'private, no-store')
        .send(stream);
    },

    /** PUT /reports/:id/tests - replace the rows with the user's corrected list. */
    async replaceTests(request: ReplaceTestsRequest, reply: FastifyReply) {
      const tests = await reportService.replaceTests(deps, request.userId, request.params.id, request.body.tests);
      return ok(reply, { tests });
    },

    /** POST /reports/:id/confirm - lock values and queue the explanation. */
    async confirm(request: IdRequest, reply: FastifyReply) {
      return ok(reply, await reportService.confirmReport(deps, request.userId, request.params.id));
    },

    /** POST /reports/:id/retry - re-queue the step that failed. */
    async retry(request: IdRequest, reply: FastifyReply) {
      return ok(reply, await reportService.retryReport(deps, request.userId, request.params.id));
    },

    /** DELETE /reports/:id - delete the report and its file. */
    async remove(request: IdRequest, reply: FastifyReply) {
      await reportService.deleteReport(deps, request.userId, request.params.id);
      return reply.status(HTTP_STATUS.NO_CONTENT).send();
    },
  };
}
