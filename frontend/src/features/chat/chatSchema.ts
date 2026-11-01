import { z } from 'zod';

import { MAX_CHAT_MESSAGE_LENGTH } from '@/constants/limits';

/** Validation rules for a chat question; the backend validates again. */
export const chatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Type a question')
    .max(MAX_CHAT_MESSAGE_LENGTH, `Keep your question under ${MAX_CHAT_MESSAGE_LENGTH} characters`),
});

export type ChatValues = z.infer<typeof chatSchema>;
