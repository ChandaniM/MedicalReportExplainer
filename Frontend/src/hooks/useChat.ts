import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CHAT_QUERY_KEY } from '../constants/api';
import type { ApiError } from '../services/apiClient';
import { askQuestion, getQuestions } from '../services/chatService';
import type { ChatMessage } from '../types/chat';

/**
 * The chat about a report: earlier messages, and a mutation to ask a new question.
 * A new question and its answer are added to the cached messages once answered.
 * @param reportId - Report id
 * @returns `messages` (query) and `ask` (mutation; call `mutate(question)`)
 */
export function useChat(reportId: string) {
  const queryClient = useQueryClient();
  const queryKey = [CHAT_QUERY_KEY, reportId];

  const messages = useQuery<ChatMessage[], ApiError>({ queryKey, queryFn: () => getQuestions(reportId) });
  const ask = useMutation<{ question: ChatMessage; answer: ChatMessage }, ApiError, string>({
    mutationFn: (question) => askQuestion(reportId, question),
    onSuccess: ({ question, answer }) =>
      queryClient.setQueryData<ChatMessage[]>(queryKey, (previous = []) => [...previous, question, answer]),
  });
  return { messages, ask };
}
