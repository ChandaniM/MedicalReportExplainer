import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/index.js';
import { saveReport } from '../services/report.service.js';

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
