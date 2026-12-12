import { z } from 'zod';
import { AUTH } from '../constants/index.js';

/** Body of POST /auth/signup and POST /auth/login. */
export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(AUTH.EMAIL_MAX).pipe(z.email('Enter a valid email address')),
  password: z
    .string()
    .min(AUTH.PASSWORD_MIN, `Password must be at least ${AUTH.PASSWORD_MIN} characters`)
    .max(AUTH.PASSWORD_MAX, `Password can be up to ${AUTH.PASSWORD_MAX} characters`),
});

export type Credentials = z.infer<typeof credentialsSchema>;
