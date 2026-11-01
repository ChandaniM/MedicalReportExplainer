import { z } from 'zod';

import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@/constants/limits';

/** Validation rules for the upload form; the backend validates the file again. */
export const uploadSchema = z.object({
  file: z
    .custom<File>((value) => value instanceof File, { error: 'Choose a report to upload' })
    .refine((file) => ALLOWED_UPLOAD_TYPES.includes(file.type), { error: 'Upload a PDF, JPG, or PNG file' })
    .refine((file) => file.size > 0, { error: 'This file is empty' })
    .refine((file) => file.size <= MAX_UPLOAD_BYTES, { error: `The file must be ${MAX_UPLOAD_MB} MB or smaller` }),
  consent: z.boolean().refine(Boolean, { error: 'Please agree before uploading' }),
});

export type UploadValues = z.infer<typeof uploadSchema>;
