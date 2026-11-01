import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MESSAGES } from '@/constants/messages';
import { ApiError } from '@/services/apiClient';
import { reportApi } from '@/services/reportService';
import { renderWithProviders } from '@/test/renderWithProviders';

import { ChatPanel } from './ChatPanel';

const CITATION = { title: 'LDL page', source: 'MedlinePlus', url: 'https://medlineplus.gov/ldl' };

/** Types a question and sends it. */
async function ask(question: string) {
  await userEvent.type(screen.getByLabelText('Your question'), question);
  await userEvent.click(screen.getByRole('button', { name: 'Send' }));
}

describe('ChatPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows an empty state and the disclaimer', () => {
    renderWithProviders(<ChatPanel reportId="r1" />);
    expect(screen.getByText(/ask about a value on your report/i)).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.DISCLAIMER)).toBeInTheDocument();
  });

  it('rejects an empty question', async () => {
    const sendChatMessage = vi.spyOn(reportApi, 'sendChatMessage');
    renderWithProviders(<ChatPanel reportId="r1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Type a question')).toBeInTheDocument();
    expect(sendChatMessage).not.toHaveBeenCalled();
  });

  it('shows the reply with citations and sends earlier turns as history', async () => {
    const sendChatMessage = vi
      .spyOn(reportApi, 'sendChatMessage')
      .mockResolvedValue({ message: 'First reply', citations: [CITATION], refused: false });
    renderWithProviders(<ChatPanel reportId="r1" />);

    await ask('Why is my LDL high?');
    expect(await screen.findByText('First reply')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'LDL page' })).toBeInTheDocument();

    await ask('Tell me more');
    await waitFor(() => expect(sendChatMessage).toHaveBeenCalledTimes(2));
    expect(sendChatMessage).toHaveBeenLastCalledWith('r1', 'Tell me more', [
      { role: 'user', content: 'Why is my LDL high?' },
      { role: 'assistant', content: 'First reply' },
    ]);
  });

  it('marks a refused question', async () => {
    vi.spyOn(reportApi, 'sendChatMessage').mockResolvedValue({ message: 'I cannot diagnose.', citations: [], refused: true });
    renderWithProviders(<ChatPanel reportId="r1" />);
    await ask('Do I have cancer?');
    expect(await screen.findByText('Only your doctor can answer this.')).toBeInTheDocument();
  });

  it('restores the question when sending fails', async () => {
    vi.spyOn(reportApi, 'sendChatMessage').mockRejectedValue(new ApiError(500, 'INTERNAL', 'Chat is unavailable'));
    renderWithProviders(<ChatPanel reportId="r1" />);
    await ask('Why is my LDL high?');
    expect(await screen.findByText('Chat is unavailable')).toBeInTheDocument();
    expect(screen.getByLabelText('Your question')).toHaveValue('Why is my LDL high?');
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
  });
});
