import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_UPLOAD_BYTES } from '@/constants/limits';
import { ROUTES } from '@/constants/routes';
import { reportApi } from '@/services/reportService';
import { ApiError } from '@/services/apiClient';
import { renderWithProviders } from '@/test/renderWithProviders';

import { UploadForm } from './UploadForm';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const REPORT = { reportId: 'r1', tests: [], warnings: [] };
const CHOOSE_FILE = /choose your lab report/i;

/** Builds a file of a given type and size. */
function makeFile(type: string, size = 10): File {
  return new File([new Uint8Array(size)], 'report', { type });
}

describe('UploadForm', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
  });

  it('requires a file and consent', async () => {
    renderWithProviders(<UploadForm />);
    await userEvent.click(screen.getByRole('button', { name: /read my report/i }));
    expect(await screen.findByText('Choose a report to upload')).toBeInTheDocument();
    expect(screen.getByText('Please agree before uploading')).toBeInTheDocument();
  });

  it('rejects an unsupported file type', async () => {
    renderWithProviders(<UploadForm />);
    await userEvent.upload(screen.getByLabelText(CHOOSE_FILE), makeFile('text/plain'), { applyAccept: false });
    expect(await screen.findByText('Upload a PDF, JPG, or PNG file')).toBeInTheDocument();
  });

  it('rejects a file over the size limit', async () => {
    renderWithProviders(<UploadForm />);
    await userEvent.upload(screen.getByLabelText(CHOOSE_FILE), makeFile('image/png', MAX_UPLOAD_BYTES + 1));
    expect(await screen.findByText(/must be 10 MB or smaller/)).toBeInTheDocument();
  });

  it('previews a valid image', async () => {
    renderWithProviders(<UploadForm />);
    await userEvent.upload(screen.getByLabelText(CHOOSE_FILE), makeFile('image/png'));
    expect(await screen.findByAltText('Preview of report')).toHaveAttribute('src', 'blob:preview');
  });

  it('uploads and moves to review', async () => {
    const uploadReport = vi.spyOn(reportApi, 'uploadReport').mockResolvedValue(REPORT);
    renderWithProviders(<UploadForm />);
    await userEvent.upload(screen.getByLabelText(CHOOSE_FILE), makeFile('image/png'));
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /read my report/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(ROUTES.REVIEW));
    expect(uploadReport).toHaveBeenCalledOnce();
    expect(screen.queryByAltText('Preview of report')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('shows a server error and stays on the page', async () => {
    vi.spyOn(reportApi, 'uploadReport').mockRejectedValue(new ApiError(422, 'UNREADABLE', 'This photo is too blurry'));
    renderWithProviders(<UploadForm />);
    await userEvent.upload(screen.getByLabelText(CHOOSE_FILE), makeFile('image/jpeg'));
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /read my report/i }));
    expect(await screen.findByText('This photo is too blurry')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
