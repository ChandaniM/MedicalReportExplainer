import { z } from 'zod';
import { CHAT_LIMITS, ERROR_CODES, HTTP_STATUS, REPORT_LIMITS } from '../constants/index.js';
import { AppError } from '../utils/AppError.js';

/** Route params for GET /reports/:id. The id must be a UUID, so it can never form a path like "../x". */
export const reportIdParamsSchema = z.object({ id: z.uuid() });

/**
 * Reads and validates the report id from route params.
 * @param params - `req.params`
 * @returns The report id
 * @throws {AppError} 400 if the id is not a valid report id
 */
export function parseReportId(params: unknown): string {
  const parsed = reportIdParamsSchema.safeParse(params);
  if (!parsed.success) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'Invalid report id');
  }
  return parsed.data.id;
}

const text = z.string().trim().max(REPORT_LIMITS.TEXT_MAX);
const optionalText = text.nullable().transform((value) => (value === '' ? null : value));

/** Body of PUT /reports/:id: the report data as edited by the user. Mirrors ReportData. */
export const reportDataSchema = z.object({
  patient: z.object({ name: optionalText, age: optionalText, sex: optionalText, patientId: optionalText }),
  report: z.object({
    lab: optionalText,
    reportType: optionalText,
    collectedOn: optionalText,
    reportedOn: optionalText,
    doctor: optionalText,
  }),
  tests: z
    .array(
      z.object({
        section: optionalText,
        name: text.min(1, 'Every test needs a name'),
        value: text,
        unit: optionalText,
        range: optionalText,
        flag: z.enum(['HIGH', 'LOW', 'ABNORMAL']).nullable(),
      }),
    )
    .max(REPORT_LIMITS.TESTS_MAX),
  notes: z.array(z.string().trim().min(1).max(REPORT_LIMITS.NOTE_MAX)).max(REPORT_LIMITS.NOTES_MAX),
});

/** Body of POST /reports/:id/questions. */
export const questionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Type a question')
    .max(CHAT_LIMITS.QUESTION_MAX, `Questions can be up to ${CHAT_LIMITS.QUESTION_MAX} characters`),
});
