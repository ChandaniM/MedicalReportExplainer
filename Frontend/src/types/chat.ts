import type { CHAT_ROLE } from '../constants/api';
import type { ExplanationSource } from './explanation';

/** One message in the chat about a report. Mirrors the backend ChatMessage. */
export interface ChatMessage {
  role: (typeof CHAT_ROLE)[keyof typeof CHAT_ROLE];
  text: string;
  at: string;
  /** Trusted passages an answer is based on (answers only). */
  sources?: ExplanationSource[];
}
