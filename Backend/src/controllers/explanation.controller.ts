import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/index.js';
import { getExplanationResult, startExplanation } from '../services/explanation.service.js';
import { parseReportId } from '../validators/report.validator.js';

/**
 * POST /api/v1/reports/:id/explain - starts explaining the report's saved data in the background.
 * @param req - Request with the report id in `params`
 * @param res - Responds 202 with `{ success: true, data: { id, status: "processing" } }`
 * @throws {AppError} 400 for an invalid id, 404 if the report does not exist, 409 if it is not read yet
 */
export async function explainReport(req: Request, res: Response): Promise<void> {
  const result = await startExplanation(parseReportId(req.params));
  res.status(HTTP_STATUS.ACCEPTED).json({ success: true, data: result });
}

/**
 * GET /api/v1/reports/:id/explanation - returns the explanation when ready, otherwise the status.
 * @param req - Request with the report id in `params`
 * @param res - Responds 200 with `{ success: true, data: { id, status, explanation? } }`
 * @throws {AppError} 400 for an invalid id, 404 if no explanation was asked for
 */
export async function getExplanation(req: Request, res: Response): Promise<void> {
  const result = await getExplanationResult(parseReportId(req.params));
  res.status(HTTP_STATUS.OK).json({ success: true, data: result });
}
