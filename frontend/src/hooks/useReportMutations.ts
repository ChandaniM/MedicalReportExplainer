import { useMutation } from '@tanstack/react-query';

import { reportApi } from '@/services/reportService';
import type { ChatTurn, ExtractedTest } from '@/types/report';

/** Uploads a report file and returns its extracted tests. */
export function useUploadReport() {
  return useMutation({ mutationFn: (file: File) => reportApi.uploadReport(file) });
}

/** Sends reviewed tests for analysis. */
export function useAnalyzeReport() {
  return useMutation({
    mutationFn: ({ reportId, tests }: { reportId: string; tests: ExtractedTest[] }) =>
      reportApi.analyzeReport(reportId, tests),
  });
}

/** Sends a chat question about a report. */
export function useSendChatMessage() {
  return useMutation({
    mutationFn: ({ reportId, message, history }: { reportId: string; message: string; history: ChatTurn[] }) =>
      reportApi.sendChatMessage(reportId, message, history),
  });
}

/** Deletes a report from the server. */
export function useDeleteReport() {
  return useMutation({ mutationFn: (reportId: string) => reportApi.deleteReport(reportId) });
}
