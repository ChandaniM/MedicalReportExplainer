import type { Request, Response } from 'express';
import { ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import { getReportResult, saveReport } from '../services/report.service.js';
import { AppError } from '../utils/AppError.js';
import { reportIdParamsSchema } from '../validators/report.validator.js';

/**
 * POST /api/v1/reports/upload - receives one report file and returns its stored metadata.
 * @param req - Request with `req.file` filled by the upload middleware
 * @param res - Responds 201 with `{ success: true, data: report }`
 */
export async function uploadReport(req: Request, res: Response): Promise<void> {
  const file = req.file && { originalName: req.file.originalname, mimeType: req.file.mimetype, buffer: req.file.buffer };
  const report = await saveReport(file);
  res.status(HTTP_STATUS.CREATED).json({ success: true, data: report });
}

/**
 * GET /api/v1/reports/:id - returns the extracted JSON when ready, otherwise the status.
 * @param req - Request with the report id in `params`
 * @param res - Responds 200 with `{ success: true, data: { id, status, report? } }`
 * @throws {AppError} 400 if the id is not a valid report id, 404 if the report does not exist
 */
export async function getReport(req: Request, res: Response): Promise<void> {
  const params = reportIdParamsSchema.safeParse(req.params);
  if (!params.success) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'Invalid report id');
  }
  const result = await getReportResult(params.data.id);
  res.status(HTTP_STATUS.OK).json({ success: true, data: result });
}
