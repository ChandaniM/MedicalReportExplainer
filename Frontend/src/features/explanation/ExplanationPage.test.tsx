import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { mockRoutes, renderWithQuery } from '../../test/utils';
import { ExplanationPage } from './ExplanationPage';

const REPORT = { id: 'report-1', originalName: 'blood test.pdf', sizeBytes: 5, mimeType: 'application/pdf', uploadedAt: '' };
const HB_SOURCE = {
  title: 'Hemoglobin Test',
  section: 'What do the results mean?',
  url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
  attribution: 'Source: MedlinePlus, National Library of Medicine',
};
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
      hasTrustedSource: true,
      sources: [HB_SOURCE],
    },
    { name: 'WBC', value: '7.6', unit: 'thou/uL', range: '4 - 10', status: 'normal', whatItMeasures: 'Cells that fight infection.', whatThisMeans: 'In range.', ...NO_ADVICE, hasTrustedSource: true, sources: [] },
    { name: 'Rare marker X', value: '3', unit: null, range: null, status: 'unknown', whatItMeasures: '', whatThisMeans: '', ...NO_ADVICE, hasTrustedSource: false, sources: [] },
  ],
  questionsForDoctor: ['Should I check my iron?'],
  disclaimer: 'This is not a diagnosis.',
};

/** GET /reports/:id/explanation answer with the given status. */
const result = (status: string) => ({
  status: 200,
  body: { success: true, data: { id: REPORT.id, status, ...(status === 'done' ? { explanation: EXPLANATION } : {}) } },
});

const NO_MESSAGES = { status: 200, body: { success: true, data: { messages: [] } } };

/**
 * Stubs the explanation answers (in order) and an empty chat.
 * @param explanation - Answers for GET /explanation
 */
const mockFetch = (...explanation: { status: number; body: unknown }[]) =>
  mockRoutes({ 'GET /explanation': explanation, 'GET /questions': [NO_MESSAGES] });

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
    expect(screen.getByRole('note')).toHaveTextContent('This is not a diagnosis.');
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://api.test/api/v1/reports/report-1/explanation');
  });

  it('shows urgent results first, with a banner that says to contact a doctor today and gives 112 and 108', async () => {
    const potassium = {
      name: 'Potassium', value: '6.9', unit: 'mmol/L', range: '3.5 - 5.1', status: 'high', urgent: true,
      whatItMeasures: 'An electrolyte.', whatThisMeans: 'Needs a doctor today.', ...NO_ADVICE, lifestyleTips: ['Contact a doctor today about this result.'],
      hasTrustedSource: true, sources: [],
    };
    const withUrgent = { ...EXPLANATION, tests: [...EXPLANATION.tests, potassium] };
    mockFetch({ status: 200, body: { success: true, data: { id: REPORT.id, status: 'done', explanation: withUrgent } } });
    renderPage();

    const banner = await screen.findByRole('alert');
    expect(within(banner).getByRole('heading', { name: 'Some results need a doctor today' })).toBeInTheDocument();
    expect(banner).toHaveTextContent('Potassium: 6.9 mmol/L');
    expect(banner).toHaveTextContent(/112.*108/);

    // The urgent card comes first and is marked Urgent.
    const cards = screen.getAllByRole('article');
    expect(within(cards[0]!).getByRole('heading', { name: 'Potassium' })).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Urgent')).toBeInTheDocument();
    expect(within(cards[1]!).queryByText('Urgent')).not.toBeInTheDocument();
  });

  it('shows a flagged sensitive result under Needs attention with a calm label and its fixed note', async () => {
    const hiv = {
      name: 'HIV 1 & 2 Antibodies', value: 'Reactive', unit: null, range: 'Non Reactive', status: 'unknown',
      sensitive: { category: 'infection', result: 'flagged' },
      whatItMeasures: '', whatThisMeans: 'This screening result is marked as positive or reactive. It always needs a confirmatory test.',
      ...NO_ADVICE, hasTrustedSource: false, sources: [],
    };
    mockFetch({ status: 200, body: { success: true, data: { id: REPORT.id, status: 'done', explanation: { ...EXPLANATION, tests: [...EXPLANATION.tests, hiv] } } } });
    renderPage();

    const card = (await screen.findAllByRole('article')).find((c) => within(c).queryByRole('heading', { name: 'HIV 1 & 2 Antibodies' }))!;
    expect(within(card).getByText('Talk to your doctor')).toBeInTheDocument();
    expect(within(card).queryByText('Not checked')).not.toBeInTheDocument();
    expect(within(card).getByText(/always needs a confirmatory test/)).toBeInTheDocument();
    expect(within(card).queryByText(/We don't have trusted information/)).not.toBeInTheDocument();
  });

  it('shows no urgent banner when nothing is urgent', async () => {
    mockFetch(result('done'));
    renderPage();
    await screen.findByText('Your hemoglobin is slightly low.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the trusted source under the card, and labels food and habits as general suggestions', async () => {
    mockFetch(result('done'));
    renderPage();
    const card = await screen.findByRole('article');
    const link = within(card).getByRole('link', { name: 'Hemoglobin Test' });
    expect(link).toHaveAttribute('href', 'https://medlineplus.gov/lab-tests/hemoglobin-test/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(within(card).getByText(/Source: MedlinePlus, National Library of Medicine/)).toBeInTheDocument();
    expect(within(card).getByText('General suggestions, not from a medical source')).toBeInTheDocument();
  });

  it('says to ask the doctor for a test with no trusted source', async () => {
    mockFetch(result('done'));
    renderPage();
    const others = await screen.findByRole('region', { name: 'Other results' });
    expect(within(others).getByText('Rare marker X')).toBeInTheDocument();
    expect(within(others).getByText(/We don't have trusted information on this test yet/)).toBeInTheDocument();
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

  it('answers a question about the report and shows the chat', async () => {
    const answer = {
      question: { role: 'user', text: 'Is my hemoglobin ok?', at: '' },
      answer: { role: 'assistant', text: 'It is a little low.', at: '', sources: [HB_SOURCE] },
    };
    const fetchMock = mockRoutes({
      'GET /explanation': [result('done')],
      'GET /questions': [NO_MESSAGES],
      'POST /questions': [{ status: 200, body: { success: true, data: answer } }],
    });
    renderPage();
    const box = await screen.findByLabelText('Your question');
    await userEvent.type(box, 'Is my hemoglobin ok?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByText('It is a little low.')).toBeInTheDocument();
    const chat = screen.getByRole('region', { name: 'Ask about your report' });
    expect(within(chat).getByRole('link', { name: 'Hemoglobin Test' })).toHaveAttribute('href', HB_SOURCE.url);
    expect(screen.getByText('Is my hemoglobin ok?')).toBeInTheDocument();
    expect(box).toHaveValue('');
    const post = (fetchMock.mock.calls as unknown as [string, RequestInit][]).find(([, init]) => init?.method === 'POST')!;
    expect(post[0]).toBe('http://api.test/api/v1/reports/report-1/questions');
    expect(JSON.parse(post[1].body as string)).toEqual({ question: 'Is my hemoglobin ok?' });
  });

  it('shows earlier questions and answers', async () => {
    mockRoutes({
      'GET /explanation': [result('done')],
      'GET /questions': [{ status: 200, body: { success: true, data: { messages: [
        { role: 'user', text: 'What is WBC?', at: '' },
        { role: 'assistant', text: 'Cells that fight infection.', at: '' },
      ] } } }],
    });
    renderPage();
    expect(await screen.findByText('What is WBC?')).toBeInTheDocument();
  });

  it('does not send an empty question', async () => {
    const fetchMock = mockFetch(result('done'));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Type a question');
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][]).some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('shows the error when the question cannot be answered, and keeps the question', async () => {
    mockRoutes({
      'GET /explanation': [result('done')],
      'GET /questions': [NO_MESSAGES],
      'POST /questions': [{ status: 502, body: { success: false, error: { code: 'AI_UNAVAILABLE', message: 'Could not get an answer right now. Please try again.' } } }],
    });
    renderPage();
    const box = await screen.findByLabelText('Your question');
    await userEvent.type(box, 'Is my hemoglobin ok?{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not get an answer right now');
    expect(box).toHaveValue('Is my hemoglobin ok?');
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
