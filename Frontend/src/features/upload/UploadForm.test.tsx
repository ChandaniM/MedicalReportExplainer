import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { UploadForm } from './UploadForm';

/** Renders the form inside a fresh query client. */
function renderForm() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UploadForm />
    </QueryClientProvider>,
  );
}

/** Stubs fetch with JSON responses, in order; the last one repeats. */
function mockFetch(...responses: { status: number; body: unknown }[]) {
  const fn = vi.fn(async () => {
    const next = responses.length > 1 ? responses.shift()! : responses[0]!;
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const ID = 'report-1';
const uploaded = { status: 201, body: { success: true, data: { id: ID, originalName: 'report.pdf', sizeBytes: 5, mimeType: 'application/pdf', uploadedAt: '' } } };
/** GET /reports/:id answer with the given status (and extracted data when done). */
const result = (status: string, data?: unknown) => ({
  status: 200,
  body: { success: true, data: { id: ID, status, ...(data ? { report: { id: ID, data } } : {}) } },
});
const EXTRACTED = { patient: { name: null }, tests: [{ name: 'Hemoglobin', value: '11.2' }], notes: [] };

const pdf = new File(['%PDF-'], 'report.pdf', { type: 'application/pdf' });
const input = () => screen.getByLabelText(/choose your lab report/i);
const submit = () => screen.getByRole('button', { name: /submit/i });

afterEach(() => vi.unstubAllGlobals());

describe('UploadForm', () => {
  it('asks for a file when none is chosen', async () => {
    const fetchMock = mockFetch(uploaded);
    renderForm();
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose a file/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a non-PDF file', async () => {
    renderForm();
    await userEvent.upload(input(), new File(['hi'], 'a.txt', { type: 'text/plain' }), { applyAccept: false });
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/only pdf, jpg, or png/i);
  });

  it('sends the PDF, waits while it is processing, then shows the extracted JSON', async () => {
    const fetchMock = mockFetch(uploaded, result('processing'), result('done', EXTRACTED));
    renderForm();
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());

    expect(await screen.findByRole('status')).toHaveTextContent(/reading your report/i);
    expect(await screen.findByLabelText(/extracted data/i)).toHaveTextContent('"Hemoglobin"');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api.test/api/v1/reports/upload');
    expect((init.body as FormData).get('file')).toBeInstanceOf(File);
    expect((fetchMock.mock.calls[1] as unknown as [string])[0]).toBe(`http://api.test/api/v1/reports/${ID}`);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shows an error when extraction failed', async () => {
    mockFetch(uploaded, result('failed'));
    renderForm();
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not read this report/i);
  });

  it('stops waiting after the time limit', async () => {
    mockFetch(uploaded, result('processing'));
    renderForm();
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/taking too long/i);
  });

  it('shows the backend error', async () => {
    mockFetch({ status: 415, body: { success: false, error: { code: 'INVALID_FILE_TYPE', message: 'Not a valid PDF' } } });
    renderForm();
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a valid pdf/i);
  });
});
