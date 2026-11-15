import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EXPLANATION_QUERY_KEY } from '../constants/api';
import type { ApiError } from '../services/apiClient';
import { startExplanation } from '../services/explanationService';
import type { ExplanationResult } from '../types/explanation';

/**
 * Starts explaining a report. Drops any cached older explanation, so the next page
 * waits for the new one instead of showing the old one.
 * @param reportId - Report id
 * @returns TanStack Query mutation; call `mutateAsync()` to start
 */
export function useStartExplanation(reportId: string) {
  const queryClient = useQueryClient();
  return useMutation<ExplanationResult, ApiError, void>({
    mutationFn: () => startExplanation(reportId),
    onSuccess: () => queryClient.removeQueries({ queryKey: [EXPLANATION_QUERY_KEY, reportId] }),
  });
}
