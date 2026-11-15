import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { mockFetch, renderWithQuery } from '../../test/utils';
import { ExplanationPage } from './ExplanationPage';

const REPORT = { id: 'report-1', originalName: 'blood test.pdf', sizeBytes: 5, mimeType: 'application/pdf', uploadedAt: '' };
const NO_ADVICE = { commonReasons: [], foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] }, lifestyleTips: [] };
const EXPLANATION = {
  reportId: REPORT.id,
  explainedAt: '',
  summary: 'Your hemoglobin is slightly low.',
  tests: [
    {
      name: 'Hemoglobin', value: '11.9', unit: 'g/dL', range: '12.0 - 15.0', status: 'low',
      whatItMeasures: 'The part of red blood cells that carries oxygen.',
      whatThisMeans: 'A little below the usual range.',
      commonReasons: ['Not enough iron-rich food'],
      foodSuggestions: { vegetarian: ['Palak sabzi'], nonVegetarian: ['Eggs'], limit: ['Tea after meals'] },
      lifestyleTips: ['Eat amla with meals'],
    },
    { name: 'WBC', value: '7.6', unit: 'thou/uL', range: '4 - 10', status: 'normal', whatItMeasures: 'Cells that fight infection.', whatThisMeans: 'In range.', ...NO_ADVICE },
  ],
  questionsForDoctor: ['Should I check my iron?'],
  disclaimer: 'This is not a diagnosis.',
};

/** GET /reports/:id/explanation answer with the given status. */
const result = (status: string) => ({
  status: 200,
  body: { success: true, data: { id: REPORT.id, status, ...(status === 'done' ? { explanation: EXPLANATION } : {}) } },
});

/** Renders the explanation page for REPORT. */
const renderPage = (onEdit = vi.fn()) => renderWithQuery(<ExplanationPage report={REPORT} onEdit={onEdit} />);

afterEach(() => vi.unstubAllGlobals());

describe('ExplanationPage', () => {
  it('waits, then shows the summary, attention cards, other results, questions and the safety note', async () => {
    const fetchMock = mockFetch(result('processing'), result('done'));
    renderPage();

    expect(await screen.findByRole('status')).toHaveTextContent(/writing your explanation/i);
    expect(await screen.findByText('Your hemoglobin is slightly low.')).toBeInTheDocument();

    const card = screen.getByRole('article');
    expect(within(card).getByRole('heading', { name: 'Hemoglobin' })).toBeInTheDocument();
    expect(within(card).getByText('Low')).toBeInTheDocument();
    expect(within(card).getByText('12.0 - 15.0 g/dL')).toBeInTheDocument();
    expect(within(card).getByText('Not enough iron-rich food')).toBeInTheDocument();
    expect(within(card).getByText('Eat amla with meals')).toBeInTheDocument();

    const others = screen.getByRole('region', { name: 'Other results' });
    expect(within(others).getByText('WBC')).toBeInTheDocument();
    expect(within(others).getByText('Normal')).toBeInTheDocument();

    expect(screen.getByText('Should I check my iron?')).toBeInTheDocument();
    expect(screen.getByText('This is not a diagnosis.')).toBeInTheDocument();
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://api.test/api/v1/reports/report-1/explanation');
  });

  it('switches food suggestions between vegetarian and non-vegetarian', async () => {
    mockFetch(result('done'));
    renderPage();
    expect(await screen.findByText('Palak sabzi')).toBeInTheDocument();
    expect(screen.queryByText('Eggs')).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Non-vegetarian'));
    expect(screen.getByText('Eggs')).toBeInTheDocument();
    expect(screen.queryByText('Palak sabzi')).not.toBeInTheDocument();
    expect(screen.getByText('Tea after meals')).toBeInTheDocument();
  });

  it('shows an error when the explanation failed', async () => {
    mockFetch(result('failed'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not explain this report/i);
  });

  it('stops waiting after the time limit', async () => {
    mockFetch(result('processing'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/taking too long/i);
  });

  it('goes back to edit the report', async () => {
    mockFetch(result('processing'));
    const onEdit = vi.fn();
    renderPage(onEdit);
    await userEvent.click(screen.getByRole('button', { name: 'Edit report' }));
    expect(onEdit).toHaveBeenCalled();
  });
});
