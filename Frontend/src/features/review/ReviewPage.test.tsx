import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { mockFetch, renderWithQuery } from '../../test/utils';
import { ReviewPage } from './ReviewPage';

const REPORT = { id: 'report-1', originalName: 'blood test.pdf', sizeBytes: 5, mimeType: 'application/pdf', uploadedAt: '' };
const DATA = {
  patient: { name: 'Asha Rao', age: '45', sex: 'F', patientId: null },
  report: { lab: 'City Lab', reportType: 'CBC', collectedOn: null, reportedOn: null, doctor: null },
  tests: [{ section: 'Blood counts', name: 'Hemoglobin', value: '11.2', unit: 'g/dL', range: '12 - 15', flag: 'LOW' }],
  notes: ['Fasting sample'],
};

/** GET /reports/:id answer with the given status (and the extracted data when done). */
const result = (status: string) => ({
  status: 200,
  body: { success: true, data: { id: REPORT.id, status, ...(status === 'done' ? { report: { ...REPORT, data: DATA } } : {}) } },
});

/** Renders the review page for REPORT. */
const renderPage = (onBack = vi.fn(), onExplained = vi.fn()) =>
  renderWithQuery(<ReviewPage report={REPORT} onBack={onBack} onExplained={onExplained} />);

afterEach(() => vi.unstubAllGlobals());

describe('ReviewPage', () => {
  it('waits while the report is read, then shows the extracted data in editable fields', async () => {
    const fetchMock = mockFetch(result('processing'), result('done'));
    renderPage();

    expect(await screen.findByRole('status')).toHaveTextContent(/reading your report/i);
    expect(await screen.findByLabelText('Name')).toHaveValue('Asha Rao');
    expect(screen.getByLabelText('Lab')).toHaveValue('City Lab');
    expect(screen.getByLabelText('Hemoglobin result')).toHaveValue('11.2');
    expect(screen.getByLabelText('Hemoglobin flag')).toHaveValue('LOW');
    expect(screen.getByRole('columnheader', { name: 'Blood counts' })).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Fasting sample');
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://api.test/api/v1/reports/report-1');
  });

  it('lets the user edit values', async () => {
    mockFetch(result('done'));
    renderPage();
    const value = await screen.findByLabelText('Hemoglobin result');

    await userEvent.clear(value);
    await userEvent.type(value, '12.4');
    await userEvent.selectOptions(screen.getByLabelText('Hemoglobin flag'), '');

    expect(value).toHaveValue('12.4');
    expect(screen.getByLabelText('Hemoglobin flag')).toHaveValue('');
  });

  it('saves the edited report', async () => {
    const fetchMock = mockFetch(result('done'));
    renderPage();
    const value = await screen.findByLabelText('Hemoglobin result');
    await userEvent.clear(value);
    await userEvent.type(value, '12.4');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
    const [url, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe('http://api.test/api/v1/reports/report-1');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string).tests[0]).toMatchObject({ name: 'Hemoglobin', value: '12.4' });
  });

  it('"Explain my report" saves the edits first, starts the explanation, then moves on', async () => {
    const fetchMock = mockFetch(result('done'), result('done'), { status: 202, body: { success: true, data: { id: REPORT.id, status: 'processing' } } });
    const onExplained = vi.fn();
    renderPage(vi.fn(), onExplained);
    await userEvent.click(await screen.findByRole('button', { name: 'Explain my report' }));

    await vi.waitFor(() => expect(onExplained).toHaveBeenCalled());
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(calls[1]![1].method).toBe('PUT');
    expect(calls[2]![0]).toBe('http://api.test/api/v1/reports/report-1/explain');
    expect(calls[2]![1].method).toBe('POST');
  });

  it('stays on the page and shows the error when the explanation cannot start', async () => {
    mockFetch(result('done'), result('done'), { status: 409, body: { success: false, error: { code: 'REPORT_NOT_READY', message: 'This report has not been read yet' } } });
    const onExplained = vi.fn();
    renderPage(vi.fn(), onExplained);
    await userEvent.click(await screen.findByRole('button', { name: 'Explain my report' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This report has not been read yet');
    expect(onExplained).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Explain my report' })).toBeEnabled();
  });

  it('does not save when a test has no name', async () => {
    const fetchMock = mockFetch(result('done'));
    renderPage();
    await userEvent.clear(await screen.findByLabelText('Hemoglobin test'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Every test needs a name');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the backend error when saving fails', async () => {
    mockFetch(result('done'), { status: 409, body: { success: false, error: { code: 'REPORT_NOT_READY', message: 'This report has not been read yet' } } });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This report has not been read yet');
  });

  it('shows an error when extraction failed', async () => {
    mockFetch(result('failed'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not read this report/i);
  });

  it('stops waiting after the time limit', async () => {
    mockFetch(result('processing'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/taking too long/i);
  });

  it('shows Review as the current step, with the file name', async () => {
    mockFetch(result('processing'));
    renderPage();
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Review');
    expect(screen.getByText('blood test.pdf')).toBeInTheDocument();
  });

  it('goes back to the upload page', async () => {
    mockFetch(result('processing'));
    const onBack = vi.fn();
    renderPage(onBack);
    await userEvent.click(screen.getByRole('button', { name: /upload another/i }));
    expect(onBack).toHaveBeenCalled();
  });
});
