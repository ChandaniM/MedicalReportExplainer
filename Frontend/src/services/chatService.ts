import { API_ENDPOINTS, JSON_CONTENT_TYPE } from '../constants/api';
import type { ChatMessage } from '../types/chat';
import { request } from './apiClient';

/**
 * Loads the questions and answers so far for a report.
 * @param id - Report id
 * @returns The messages, oldest first
 * @throws {ApiError} When the report does not exist, is not read yet, or the backend is unreachable
 */
export async function getQuestions(id: string): Promise<ChatMessage[]> {
  const data = await request<{ messages: ChatMessage[] }>(API_ENDPOINTS.QUESTIONS(id));
  return data.messages;
}

/**
 * Asks a question about a report and waits for the answer.
 * @param id - Report id
 * @param question - The question (already validated)
 * @returns The saved question and answer
 * @throws {ApiError} When the question is invalid, the AI cannot answer, or the backend is unreachable
 */
export async function askQuestion(id: string, question: string): Promise<{ question: ChatMessage; answer: ChatMessage }> {
  return request(API_ENDPOINTS.QUESTIONS(id), {
    method: 'POST',
    headers: { 'Content-Type': JSON_CONTENT_TYPE },
    body: JSON.stringify({ question }),
  });
}
