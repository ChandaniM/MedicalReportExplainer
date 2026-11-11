import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MESSAGES } from '@/constants/messages';
import { ROUTES } from '@/constants/routes';
import { useReportSession } from '@/context/ReportSessionContext';
import { ApiError } from '@/services/apiClient';
import { reportApi } from '@/services/reportService';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { AnalysisResult, AnalyzedTest } from '@/types/report';

import { ResultsView } from './ResultsView';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const LDL: AnalyzedTest = { id: 'ldl', name: 'LDL', value: '162', unit: 'mg/dL', referenceRange: '< 100', status: 'HIGH' };
const POTASSIUM: AnalyzedTest = { id: 'k', name: 'Potassium', value: '2.4', unit: 'mmol/L', referenceRange: '3.5 - 5.1', status: 'CRITICAL' };

const ANALYSIS: AnalysisResult = {
  reportId: 'r1',
  panels: [{ name: 'Lipid profile', tests: [LDL] }],
  explanations: [
    {
      testId: 'ldl',
      testName: 'LDL',
      status: 'HIGH',
      whatItMeasures: 'Measures LDL.',
      whatItCanMean: 'Can add to deposits.',
      commonCauses: ['Diet'],
      citations: [{ title: 'LDL page', source: 'MedlinePlus', url: 'https://medlineplus.gov/ldl' }],
      insufficientContext: false,
    },
  ],
  doctorQuestions: ['What could explain my LDL?'],
};

/** Loads an analysis into the session, then shows the results. */
function ResultsWith({ analysis }: { analysis: AnalysisResult }) {
  const { saveAnalysis } = useReportSession();
  useEffect(() => saveAnalysis(analysis), [analysis, saveAnalysis]);
  return <ResultsView />;
}

describe('ResultsView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
  });

  it('shows an empty state with no analysis', () => {
    renderWithProviders(<ResultsView />);
    expect(screen.getByText(MESSAGES.NO_REPORT_TITLE)).toBeInTheDocument();
  });

  it('shows the summary, explanation, citation, questions, and disclaimer', async () => {
    renderWithProviders(<ResultsWith analysis={ANALYSIS} />);
    expect(await screen.findByText('1 value needs attention: LDL.')).toBeInTheDocument();
    expect(screen.getByText('Measures LDL.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'LDL page' })).toHaveAttribute('href', 'https://medlineplus.gov/ldl');
    expect(screen.getByText('What could explain my LDL?')).toBeInTheDocument();
    expect(screen.getAllByText(MESSAGES.DISCLAIMER).length).toBeGreaterThan(0);
  });

  it('has no critical banner without critical values', async () => {
    renderWithProviders(<ResultsWith analysis={ANALYSIS} />);
    await screen.findByText('Your results explained');
    expect(screen.queryByText(MESSAGES.CRITICAL_TITLE)).not.toBeInTheDocument();
  });

  it('shows the critical banner for critical values', async () => {
    const analysis = { ...ANALYSIS, panels: [{ name: 'Kidney', tests: [LDL, POTASSIUM] }] };
    renderWithProviders(<ResultsWith analysis={analysis} />);
    const heading = await screen.findByRole('heading', { name: MESSAGES.CRITICAL_TITLE });
    expect(heading.closest('[role="alert"]')).toHaveTextContent('Potassium: 2.4 mmol/L');
  });

  it('never shows explanation text that has no source', async () => {
    const unsourced = { ...ANALYSIS.explanations[0], citations: [], whatItMeasures: 'Unsourced claim' };
    renderWithProviders(<ResultsWith analysis={{ ...ANALYSIS, explanations: [unsourced] }} />);
    expect(await screen.findByText(MESSAGES.NOT_ENOUGH_INFORMATION)).toBeInTheDocument();
    expect(screen.queryByText('Unsourced claim')).not.toBeInTheDocument();
  });

  it('groups unsourced explanations into one note instead of repeating it', async () => {
    const grounded = ANALYSIS.explanations[0];
    const noSource = { ...grounded, citations: [], insufficientContext: true };
    const explanations = [
      grounded,
      { ...noSource, testId: 'hb', testName: 'Hemoglobin', whatItMeasures: 'Unsourced HB' },
      { ...noSource, testId: 'mcv', testName: 'MCV', whatItMeasures: 'Unsourced MCV' },
    ];
    renderWithProviders(<ResultsWith analysis={{ ...ANALYSIS, explanations }} />);
    expect(await screen.findByText('Measures LDL.')).toBeInTheDocument();
    expect(screen.getByText('Hemoglobin, MCV')).toBeInTheDocument();
    expect(screen.getAllByText(MESSAGES.NOT_ENOUGH_INFORMATION_MANY)).toHaveLength(1);
    expect(screen.queryByText(/Unsourced/)).not.toBeInTheDocument();
  });

  it('counts tests that could not be compared', async () => {
    const unknown: AnalyzedTest = { ...LDL, id: 'x', name: 'Odd test', status: 'UNKNOWN' };
    const analysis = { ...ANALYSIS, panels: [{ name: 'Other', tests: [unknown] }] };
    renderWithProviders(<ResultsWith analysis={analysis} />);
    expect(await screen.findByText(/1 could not be compared/)).toBeInTheDocument();
  });

  it('clears the session and returns to upload after deleting', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(reportApi, 'deleteReport').mockResolvedValue();
    renderWithProviders(<ResultsWith analysis={ANALYSIS} />);
    await userEvent.click(await screen.findByRole('button', { name: /delete report/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(ROUTES.UPLOAD));
  });

  it('keeps the report on screen when deletion fails', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(reportApi, 'deleteReport').mockRejectedValue(new ApiError(500, 'INTERNAL', 'Could not delete'));
    renderWithProviders(<ResultsWith analysis={ANALYSIS} />);
    await userEvent.click(await screen.findByRole('button', { name: /delete report/i }));
    expect(await screen.findByText('Could not delete')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('does nothing when deletion is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deleteReport = vi.spyOn(reportApi, 'deleteReport').mockResolvedValue();
    renderWithProviders(<ResultsWith analysis={ANALYSIS} />);
    await userEvent.click(await screen.findByRole('button', { name: /delete report/i }));
    expect(deleteReport).not.toHaveBeenCalled();
  });
});
