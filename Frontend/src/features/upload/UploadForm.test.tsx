import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { UploadForm } from './UploadForm';

/** Renders the form inside a fresh query client. */
function renderForm() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UploadForm />
    </QueryClientProvider>,
  );
}

/** Stubs fetch with a JSON response. */
function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const pdf = new File(['%PDF-'], 'report.pdf', { type: 'application/pdf' });
const input = () => screen.getByLabelText(/choose your lab report/i);
const submit = () => screen.getByRole('button', { name: /submit/i });

afterEach(() => vi.unstubAllGlobals());

describe('UploadForm', () => {
  it('asks for a file when none is chosen', async () => {
    const fetchMock = mockFetch(201, {});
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

  it('sends the PDF to the backend on submit', async () => {
    const fetchMock = mockFetch(201, { success: true, data: { id: 'x', originalName: 'report.pdf', sizeBytes: 5, mimeType: 'application/pdf', uploadedAt: '' } });
    renderForm();
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());

    expect(await screen.findByRole('status')).toHaveTextContent(/file sent/i);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api.test/api/v1/reports/upload');
    expect((init.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('shows the backend error', async () => {
    mockFetch(415, { success: false, error: { code: 'INVALID_FILE_TYPE', message: 'Not a valid PDF' } });
    renderForm();
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a valid pdf/i);
  });
});
