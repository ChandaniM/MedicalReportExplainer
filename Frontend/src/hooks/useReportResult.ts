import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { config } from '../config';
import { REPORT_QUERY_KEY, REPORT_STATUS } from '../constants/api';
import type { ApiError } from '../services/apiClient';
import { getReport } from '../services/reportService';
import type { ReportResult } from '../types/report';

/**
 * Asks the backend for a report's extracted JSON, again every `pollIntervalMs` while it is
 * still processing, and stops once it is done, has failed, or `pollTimeoutMs` has passed.
 * @param reportId - Report id returned by the upload
 * @returns The query, plus `timedOut` when the report was still processing at the time limit
 */
export function useReportResult(reportId: string) {
  const [startedAt] = useState(Date.now);

  /** True once the last answer arrived after the time limit. */
  const isPastLimit = (answeredAt: number) => answeredAt - startedAt >= config.pollTimeoutMs;

  const query = useQuery<ReportResult, ApiError>({
    queryKey: [REPORT_QUERY_KEY, reportId],
    queryFn: () => getReport(reportId),
    refetchInterval: ({ state }) =>
      state.data?.status === REPORT_STATUS.PROCESSING && !isPastLimit(state.dataUpdatedAt) ? config.pollIntervalMs : false,
  });
  const timedOut = query.data?.status === REPORT_STATUS.PROCESSING && isPastLimit(query.dataUpdatedAt);
  return { ...query, timedOut };
}
