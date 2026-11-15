import type { CHAT_ROLE } from '../constants/api';

/** One message in the chat about a report. Mirrors the backend ChatMessage. */
export interface ChatMessage {
  role: (typeof CHAT_ROLE)[keyof typeof CHAT_ROLE];
  text: string;
  at: string;
}
