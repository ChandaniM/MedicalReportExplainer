import type { Request, Response } from 'express';
import { ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import { getReportResult, saveReport, saveReportData } from '../services/report.service.js';
import { AppError } from '../utils/AppError.js';
import { parseReportId, reportDataSchema } from '../validators/report.validator.js';

/**
 * POST /api/v1/reports/upload - receives one report file and returns its stored metadata.
 * @param req - Request with `req.file` filled by the upload middleware
 * @param res - Responds 201 with `{ success: true, data: report }`
 */
export async function uploadReport(req: Request, res: Response): Promise<void> {
  const file = req.file && { originalName: req.file.originalname, mimeType: req.file.mimetype, buffer: req.file.buffer };
  // requireAuth runs before this route, so the user is always set here.
  const report = await saveReport(file, req.user!.id);
  res.status(HTTP_STATUS.CREATED).json({ success: true, data: report });
}

/**
 * GET /api/v1/reports/:id - returns the extracted JSON when ready, otherwise the status.
 * @param req - Request with the report id in `params`
 * @param res - Responds 200 with `{ success: true, data: { id, status, report? } }`
 * @throws {AppError} 400 if the id is not a valid report id, 404 if the report does not exist
 */
export async function getReport(req: Request, res: Response): Promise<void> {
  const result = await getReportResult(parseReportId(req.params));
  res.status(HTTP_STATUS.OK).json({ success: true, data: result });
}

/**
 * PUT /api/v1/reports/:id - saves the user's edits to the extracted report data.
 * @param req - Request with the report id in `params` and the edited ReportData as the JSON body
 * @param res - Responds 200 with `{ success: true, data: { id, status: "done", report } }`
 * @throws {AppError} 400 for an invalid id or body, 404 if the report does not exist, 409 if it is not read yet
 */
export async function updateReport(req: Request, res: Response): Promise<void> {
  const id = parseReportId(req.params);
  const body = reportDataSchema.safeParse(req.body);
  if (!body.success) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, body.error.issues[0]?.message ?? 'Invalid report data');
  }
  const result = await saveReportData(id, body.data);
  res.status(HTTP_STATUS.OK).json({ success: true, data: result });
}
