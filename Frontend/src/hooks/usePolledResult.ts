import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { config } from '../config';
import { REPORT_STATUS } from '../constants/api';
import type { ApiError } from '../services/apiClient';

/**
 * Fetches a background result, again every `pollIntervalMs` while it is still processing,
 * and stops once it is done, has failed, or `pollTimeoutMs` has passed.
 * @param queryKey - TanStack Query cache key
 * @param fetchResult - Loads the current result from the backend
 * @returns The query, plus `timedOut` when it was still processing at the time limit
 */
export function usePolledResult<T extends { status: string }>(queryKey: readonly unknown[], fetchResult: () => Promise<T>) {
  const [startedAt] = useState(Date.now);

  /** True once the last answer arrived after the time limit. */
  const isPastLimit = (answeredAt: number) => answeredAt - startedAt >= config.pollTimeoutMs;

  const query = useQuery<T, ApiError>({
    queryKey,
    queryFn: fetchResult,
    refetchInterval: ({ state }) =>
      state.data?.status === REPORT_STATUS.PROCESSING && !isPastLimit(state.dataUpdatedAt) ? config.pollIntervalMs : false,
  });
  const timedOut = query.data?.status === REPORT_STATUS.PROCESSING && isPastLimit(query.dataUpdatedAt);
  return { ...query, timedOut };
}
