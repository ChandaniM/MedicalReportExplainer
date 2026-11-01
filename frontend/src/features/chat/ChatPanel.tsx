'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/Button';
import { Disclaimer } from '@/components/Disclaimer';
import { ErrorNotice } from '@/components/ErrorNotice';
import { TextField } from '@/components/TextField';
import { MAX_CHAT_HISTORY_MESSAGES } from '@/constants/limits';
import { useSendChatMessage } from '@/hooks/useReportMutations';
import { getErrorMessage } from '@/services/apiClient';
import type { ChatTurn } from '@/types/report';

import { ChatMessageList, type DisplayMessage } from './ChatMessageList';
import { chatSchema, type ChatValues } from './chatSchema';

/**
 * Follow-up chat about a report. History lives only in this component and is sent with
 * each question, so the server needs no chat storage. Render it with `key={reportId}`.
 * @param props.reportId - The current report
 * @returns The chat panel
 */
export function ChatPanel({ reportId }: { reportId: string }) {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const sendMessage = useSendChatMessage();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChatValues>({ resolver: zodResolver(chatSchema), defaultValues: { message: '' } });

  /** Sends a question; on failure, removes it from the log and puts it back in the box. */
  const onSubmit = async ({ message }: ChatValues) => {
    const history: ChatTurn[] = messages
      .slice(-MAX_CHAT_HISTORY_MESSAGES)
      .map(({ role, content }) => ({ role, content }));
    const userMessage: DisplayMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: message,
      citations: [],
      refused: false,
    };

    setMessages((current) => [...current, userMessage]);
    reset();
    try {
      const reply = await sendMessage.mutateAsync({ reportId, message, history });
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: 'assistant', content: reply.message, citations: reply.citations, refused: reply.refused },
      ]);
    } catch {
      setMessages((current) => current.filter((item) => item.id !== userMessage.id));
      reset({ message });
    }
  };

  return (
    <section aria-labelledby="chat-heading" className="space-y-4 rounded-xl border border-line bg-surface p-4">
      <h2 id="chat-heading" className="text-xl font-bold">Ask about your report</h2>
      <ChatMessageList messages={messages} isWaiting={isSubmitting} />
      {sendMessage.error && <ErrorNotice message={getErrorMessage(sendMessage.error)} />}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <TextField
          id="chat-message"
          label="Your question"
          autoComplete="off"
          error={errors.message?.message}
          className="grow"
          {...register('message')}
        />
        <Button type="submit" disabled={isSubmitting} className="sm:mt-6">
          Send
        </Button>
      </form>

      <Disclaimer />
    </section>
  );
}
