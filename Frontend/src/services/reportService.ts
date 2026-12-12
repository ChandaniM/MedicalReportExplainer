import { API_ENDPOINTS, JSON_CONTENT_TYPE, UPLOAD_FIELD_NAME } from '../constants/api';
import type { ReportData, ReportResult, UploadedReport } from '../types/report';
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

/**
 * Asks the backend for a report's extracted JSON.
 * @param id - Report id returned by the upload
 * @returns The JSON when ready, otherwise the status ("processing" or "failed")
 * @throws {ApiError} When the report does not exist or the backend is unreachable
 */
export async function getReport(id: string): Promise<ReportResult> {
  return request<ReportResult>(API_ENDPOINTS.REPORT(id));
}

/**
 * Saves the user's edits to a report's extracted data.
 * @param id - Report id
 * @param data - The edited report data
 * @returns The saved report
 * @throws {ApiError} When the data is invalid, the report is not ready, or the backend is unreachable
 */
export async function saveReport(id: string, data: ReportData): Promise<ReportResult> {
  return request<ReportResult>(API_ENDPOINTS.REPORT(id), {
    method: 'PUT',
    headers: { 'Content-Type': JSON_CONTENT_TYPE },
    body: JSON.stringify(data),
  });
}
