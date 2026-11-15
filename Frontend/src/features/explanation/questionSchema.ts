import { z } from 'zod';
import { QUESTION_MAX_LENGTH } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';

/** Checks a question before sending it. The backend validates it again. */
export const questionSchema = z
  .string()
  .trim()
  .min(1, MESSAGES.ERROR_QUESTION_REQUIRED)
  .max(QUESTION_MAX_LENGTH, MESSAGES.ERROR_QUESTION_TOO_LONG(QUESTION_MAX_LENGTH));
