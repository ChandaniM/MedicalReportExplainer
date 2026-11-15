import { API_ENDPOINTS } from '../constants/api';
import type { ExplanationResult } from '../types/explanation';
import { request } from './apiClient';

/**
 * Asks the backend to start explaining a report's saved data.
 * @param id - Report id
 * @returns Status "processing"
 * @throws {ApiError} When the report does not exist, is not read yet, or the backend is unreachable
 */
export async function startExplanation(id: string): Promise<ExplanationResult> {
  return request<ExplanationResult>(API_ENDPOINTS.EXPLAIN(id), { method: 'POST' });
}

/**
 * Asks the backend for a report's explanation.
 * @param id - Report id
 * @returns The explanation when ready, otherwise the status ("processing" or "failed")
 * @throws {ApiError} When no explanation was asked for or the backend is unreachable
 */
export async function getExplanation(id: string): Promise<ExplanationResult> {
  return request<ExplanationResult>(API_ENDPOINTS.EXPLANATION(id));
}
