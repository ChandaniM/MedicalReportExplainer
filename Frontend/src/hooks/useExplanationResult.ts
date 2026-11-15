import { EXPLANATION_QUERY_KEY } from '../constants/api';
import { getExplanation } from '../services/explanationService';
import { usePolledResult } from './usePolledResult';

/**
 * Waits for a report's explanation (see usePolledResult).
 * @param reportId - Report id
 * @returns The polled query, plus `timedOut`
 */
export function useExplanationResult(reportId: string) {
  return usePolledResult([EXPLANATION_QUERY_KEY, reportId], () => getExplanation(reportId));
}
