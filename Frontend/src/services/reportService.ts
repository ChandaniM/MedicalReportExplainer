import { API_ENDPOINTS, UPLOAD_FIELD_NAME } from '../constants/api';
import type { UploadedReport } from '../types/report';
import { request } from './apiClient';

/**
 * Sends one report file to the backend as multipart/form-data.
 * @param file - The file chosen by the user (already validated)
 * @returns Metadata for the stored report
 * @throws {ApiError} When the backend rejects the file or is unreachable
 */
export async function uploadReport(file: File): Promise<UploadedReport> {
  const formData = new FormData();
  formData.append(UPLOAD_FIELD_NAME, file);
  return request<UploadedReport>(API_ENDPOINTS.UPLOAD_REPORTS, { method: 'POST', body: formData });
}
