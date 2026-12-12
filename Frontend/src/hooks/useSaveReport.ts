import { useMutation, useQueryClient } from '@tanstack/react-query';
import { REPORT_QUERY_KEY } from '../constants/api';
import type { ApiError } from '../services/apiClient';
import { saveReport } from '../services/reportService';
import type { ReportData, ReportResult } from '../types/report';

/**
 * Save mutation for a report's edited data. On success the cached report is replaced
 * with the saved version, so the page never shows stale data.
 * @param reportId - Report id
 * @returns TanStack Query mutation; call `mutate(data)` to save
 */
export function useSaveReport(reportId: string) {
  const queryClient = useQueryClient();
  return useMutation<ReportResult, ApiError, ReportData>({
    mutationFn: (data) => saveReport(reportId, data),
    onSuccess: (saved) => queryClient.setQueryData([REPORT_QUERY_KEY, reportId], saved),
  });
}
