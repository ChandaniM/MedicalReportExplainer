import { config } from '@/config';
import { API_PATHS } from '@/constants/routes';
import type { AnalysisResult, ChatReply, ChatTurn, ExtractedReport, ExtractedTest, ReportApi } from '@/types/report';

import { request } from './apiClient';
import { mockReportApi } from './mockReportApi';

/** Backend client for report operations. */
const httpReportApi: ReportApi = {
  /**
   * Uploads a report file for reading. The user has already given consent in the form.
   * @param file - The validated PDF or image
   * @returns The tests read from the report
   */
  uploadReport(file: File): Promise<ExtractedReport> {
    const body = new FormData();
    body.append('file', file);
    body.append('consent', 'true');
    return request<ExtractedReport>(API_PATHS.REPORTS, { method: 'POST', body });
  },

  /**
   * Sends user-reviewed tests for status rules and explanations.
   * @param reportId - The uploaded report's id
   * @param tests - The reviewed tests
   * @returns The full analysis
   */
  analyzeReport(reportId: string, tests: ExtractedTest[]): Promise<AnalysisResult> {
    return request<AnalysisResult>(API_PATHS.analysis(reportId), {
      method: 'POST',
      body: JSON.stringify({ tests }),
    });
  },

  /**
   * Asks a follow-up question about the report.
   * @param reportId - The uploaded report's id
   * @param message - The user's question
   * @param history - Earlier turns in this session
   * @returns The assistant's reply
   */
  sendChatMessage(reportId: string, message: string, history: ChatTurn[]): Promise<ChatReply> {
    return request<ChatReply>(API_PATHS.chat(reportId), {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    });
  },

  /**
   * Deletes a report and everything derived from it on the server.
   * @param reportId - The report to delete
   */
  deleteReport(reportId: string): Promise<void> {
    return request<void>(API_PATHS.report(reportId), { method: 'DELETE' });
  },
};

/** The active report client: sample data in demo mode, otherwise the backend. */
export const reportApi: ReportApi = config.useMockApi ? mockReportApi : httpReportApi;
