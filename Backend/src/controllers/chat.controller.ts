import type { Request, Response } from 'express';
import { ERROR_CODES, HTTP_STATUS } from '../constants/index.js';
import { askQuestion, getChat } from '../services/chat.service.js';
import { AppError } from '../utils/AppError.js';
import { parseReportId, questionSchema } from '../validators/report.validator.js';

/**
 * GET /api/v1/reports/:id/questions - returns the questions and answers so far.
 * @param req - Request with the report id in `params`
 * @param res - Responds 200 with `{ success: true, data: { messages } }`
 * @throws {AppError} 400 for an invalid id, 404 if the report does not exist, 409 if it is not read yet
 */
export async function listQuestions(req: Request, res: Response): Promise<void> {
  const messages = await getChat(parseReportId(req.params));
  res.status(HTTP_STATUS.OK).json({ success: true, data: { messages } });
}

/**
 * POST /api/v1/reports/:id/questions - answers a question using this report's data only.
 * @param req - Request with the report id in `params` and `{ question }` as the JSON body
 * @param res - Responds 200 with `{ success: true, data: { question, answer } }`
 * @throws {AppError} 400 for an invalid id or question, 404/409 for a missing or unread report,
 *   409 when another answer is in progress or the limit is reached, 502 when the AI cannot answer
 */
export async function createQuestion(req: Request, res: Response): Promise<void> {
  const id = parseReportId(req.params);
  const body = questionSchema.safeParse(req.body);
  if (!body.success) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, body.error.issues[0]?.message ?? 'Invalid question');
  }
  const result = await askQuestion(id, body.data.question);
  res.status(HTTP_STATUS.OK).json({ success: true, data: result });
}
