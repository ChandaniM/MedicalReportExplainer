import { useMutation } from '@tanstack/react-query';
import { uploadReport } from '../services/reportService';
import type { ApiError } from '../services/apiClient';
import type { UploadedReport } from '../types/report';

/**
 * Upload mutation with pending, error, and success state.
 * @returns TanStack Query mutation; call `mutate(file)` to send
 */
export function useUploadReport() {
  return useMutation<UploadedReport, ApiError, File>({ mutationFn: uploadReport });
}
