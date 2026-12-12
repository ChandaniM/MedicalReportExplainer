import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';

/** Checks the login and sign-up form before sending it. The backend validates it again. */
export const credentialsSchema = z.object({
  email: z.string().trim().pipe(z.email(MESSAGES.ERROR_EMAIL)),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, MESSAGES.ERROR_PASSWORD_SHORT(PASSWORD_MIN_LENGTH))
    .max(PASSWORD_MAX_LENGTH, MESSAGES.ERROR_PASSWORD_LONG(PASSWORD_MAX_LENGTH)),
});
