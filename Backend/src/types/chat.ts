import type { CHAT_ROLE } from '../constants/index.js';
import type { ExplanationSource } from './explanation.js';

/** One message in the chat about a report. */
export interface ChatMessage {
  role: (typeof CHAT_ROLE)[keyof typeof CHAT_ROLE];
  text: string;
  at: string;
  /** Trusted passages an answer is based on (answers only). */
  sources?: ExplanationSource[];
}

/** Contents of the `<id>.chat.json` file. */
export interface Chat {
  reportId: string;
  messages: ChatMessage[];
}

/** Gemini's answer. Mirrors QUESTION_SCHEMA. */
export interface GeminiAnswer {
  answer: string;
  /** Ids of the given passages the answer is based on. */
  usedSources: string[];
}
