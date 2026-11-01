import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROUTES } from '@/constants/routes';
import { ApiError } from '@/services/apiClient';
import { reportApi } from '@/services/reportService';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { ExtractedReport } from '@/types/report';

import { ReviewForm } from './ReviewForm';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const TEST = { id: 'ldl', name: 'LDL', value: '162', unit: 'mg/dL', referenceRange: '< 100' };
const REPORT: ExtractedReport = { reportId: 'r1', tests: [TEST], warnings: [] };
const ANALYSIS = { reportId: 'r1', panels: [], explanations: [], doctorQuestions: [] };

describe('ReviewForm', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
  });

  it('shows extracted values for editing', () => {
    renderWithProviders(<ReviewForm report={REPORT} />);
    expect(screen.getByLabelText('Result')).toHaveValue('162');
    expect(screen.getByLabelText('Normal range')).toHaveValue('< 100');
  });

  it('requires confirmation and a result', async () => {
    renderWithProviders(<ReviewForm report={REPORT} />);
    await userEvent.clear(screen.getByLabelText('Result'));
    await userEvent.click(screen.getByRole('button', { name: /explain my results/i }));
    expect(await screen.findByText('Enter the result')).toBeInTheDocument();
    expect(screen.getByText('Please confirm you checked the values')).toBeInTheDocument();
  });

  it('sends edited values, keeping the test id, and moves to results', async () => {
    const analyzeReport = vi.spyOn(reportApi, 'analyzeReport').mockResolvedValue(ANALYSIS);
    renderWithProviders(<ReviewForm report={REPORT} />);
    const result = screen.getByLabelText('Result');
    await userEvent.clear(result);
    await userEvent.type(result, '150');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /explain my results/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(ROUTES.RESULTS));
    expect(analyzeReport).toHaveBeenCalledWith('r1', [{ ...TEST, value: '150' }]);
  });

  it('adds and removes rows, and blocks an empty list', async () => {
    renderWithProviders(<ReviewForm report={REPORT} />);
    await userEvent.click(screen.getByRole('button', { name: /add a test/i }));
    expect(screen.getAllByLabelText('Test')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Remove test 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove test 1' }));
    expect(screen.getByText(/no tests were found/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /explain my results/i }));
    expect(await screen.findByText('Add at least one test')).toBeInTheDocument();
  });

  it('shows a server error', async () => {
    vi.spyOn(reportApi, 'analyzeReport').mockRejectedValue(new ApiError(500, 'INTERNAL', 'Analysis failed'));
    renderWithProviders(<ReviewForm report={REPORT} />);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /explain my results/i }));
    expect(await screen.findByText('Analysis failed')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
