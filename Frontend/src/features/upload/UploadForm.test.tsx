import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { mockFetch, renderWithQuery } from '../../test/utils';
import { UploadForm } from './UploadForm';

const REPORT = { id: 'report-1', originalName: 'report.pdf', sizeBytes: 5, mimeType: 'application/pdf', uploadedAt: '' };
const pdf = new File(['%PDF-'], 'report.pdf', { type: 'application/pdf' });
const input = () => screen.getByLabelText(/choose your lab report/i);
const submit = () => screen.getByRole('button', { name: /submit/i });

afterEach(() => vi.unstubAllGlobals());

describe('UploadForm', () => {
  it('asks for a file when none is chosen', async () => {
    const fetchMock = mockFetch({ status: 201, body: {} });
    renderWithQuery(<UploadForm onUploaded={vi.fn()} />);
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose a file/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a non-PDF file', async () => {
    renderWithQuery(<UploadForm onUploaded={vi.fn()} />);
    await userEvent.upload(input(), new File(['hi'], 'a.txt', { type: 'text/plain' }), { applyAccept: false });
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/only pdf, jpg, or png/i);
  });

  it('sends the PDF and hands the stored report to the next page', async () => {
    const fetchMock = mockFetch({ status: 201, body: { success: true, data: REPORT } });
    const onUploaded = vi.fn();
    renderWithQuery(<UploadForm onUploaded={onUploaded} />);
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());

    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(REPORT));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api.test/api/v1/reports/upload');
    expect((init.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('shows the backend error', async () => {
    mockFetch({ status: 415, body: { success: false, error: { code: 'INVALID_FILE_TYPE', message: 'Not a valid PDF' } } });
    renderWithQuery(<UploadForm onUploaded={vi.fn()} />);
    await userEvent.upload(input(), pdf);
    await userEvent.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a valid pdf/i);
  });
});
