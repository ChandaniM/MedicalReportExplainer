import { REPORT_QUERY_KEY } from '../constants/api';
import { getReport } from '../services/reportService';
import { usePolledResult } from './usePolledResult';

/**
 * Waits for a report's extracted JSON (see usePolledResult).
 * @param reportId - Report id returned by the upload
 * @returns The polled query, plus `timedOut`
 */
export function useReportResult(reportId: string) {
  return usePolledResult([REPORT_QUERY_KEY, reportId], () => getReport(reportId));
}
