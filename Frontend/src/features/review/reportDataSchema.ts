import { z } from 'zod';
import { MESSAGES } from '../../constants/messages';

/** Checks the edited report before saving. The backend validates it again. */
export const reportDataSchema = z.object({
  tests: z.array(z.object({ name: z.string().trim().min(1, MESSAGES.ERROR_TEST_NAME) })),
});
