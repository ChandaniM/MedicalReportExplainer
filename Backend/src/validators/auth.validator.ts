import { z } from 'zod';

import { SEX_VALUES } from '../constants/index.js';

const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;

/** Body for POST /auth/signup. Consent must be exactly `true`. */
export const signupBody = z.object({
  email: z.email('Enter a valid email address').max(MAX_EMAIL_LENGTH),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH),
  name: z.string().trim().min(1, 'Enter your name').max(MAX_NAME_LENGTH),
  sex: z.enum(SEX_VALUES).nullish(),
  dateOfBirth: z.iso
    .date('Use the format YYYY-MM-DD')
    .refine((value) => new Date(value) <= new Date(), 'Date of birth cannot be in the future')
    .nullish(),
  consent: z.literal(true, { error: 'Please agree to the data notice to create an account' }),
});

/** Body for POST /auth/login. Length limits stop huge inputs reaching bcrypt. */
export const loginBody = z.object({
  email: z.email('Enter a valid email address').max(MAX_EMAIL_LENGTH),
  password: z.string().min(1, 'Enter your password').max(MAX_PASSWORD_LENGTH),
});

export type SignupBody = z.infer<typeof signupBody>;
export type LoginBody = z.infer<typeof loginBody>;
