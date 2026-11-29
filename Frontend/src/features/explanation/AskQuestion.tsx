import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { SourceList } from '../../components/SourceList';
import { StatusMessage } from '../../components/StatusMessage';
import { CHAT_ROLE, QUESTION_MAX_LENGTH } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useChat } from '../../hooks/useChat';
import { questionSchema } from './questionSchema';

const TITLE_ID = 'ask-title';
const INPUT_ID = 'ask-question';
const NOTE_ID = 'ask-note';

/**
 * "Ask about your report": earlier questions and answers, and a box to ask a new one.
 * Answers come from the backend, based only on this report's data.
 * @param props.reportId - Report id
 * @returns The question card
 */
export function AskQuestion({ reportId }: { reportId: string }) {
  const [question, setQuestion] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const { messages, ask } = useChat(reportId);

  /** Validates and sends the question; clears the box once it is answered. */
  const handleSubmit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const result = questionSchema.safeParse(question);
    if (!result.success) {
      setValidationError(result.error.issues[0]?.message ?? MESSAGES.ERROR_GENERIC);
      return;
    }
    ask.mutate(result.data, { onSuccess: () => setQuestion('') });
  };

  /** Enter sends; Shift+Enter adds a new line. */
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!ask.isPending) handleSubmit();
    }
  };

  const errorMessage = validationError ?? ask.error?.message ?? messages.error?.message;

  return (
    <section className="card ask" aria-labelledby={TITLE_ID}>
      <h2 id={TITLE_ID} className="card__heading">{MESSAGES.ASK_TITLE}</h2>
      <p className="ask__intro">{MESSAGES.ASK_INTRO}</p>

      {(messages.data?.length ?? 0) > 0 && (
        <ol className="chat" aria-live="polite">
          {messages.data?.map((message, index) => (
            // Messages are only ever appended, so the index is a stable key.
            <li key={index} className={`chat__message chat__message--${message.role}`}>
              <span className="chat__author">{message.role === CHAT_ROLE.USER ? MESSAGES.ASK_YOU : MESSAGES.ASK_ASSISTANT}</span>
              <p className="chat__text">{message.text}</p>
              {message.sources && <SourceList sources={message.sources} />}
            </li>
          ))}
        </ol>
      )}

      <form className="ask__form" onSubmit={handleSubmit} noValidate>
        <label htmlFor={INPUT_ID} className="visually-hidden">{MESSAGES.ASK_LABEL}</label>
        <textarea
          id={INPUT_ID}
          className="input input--textarea ask__input"
          rows={2}
          maxLength={QUESTION_MAX_LENGTH}
          value={question}
          placeholder={MESSAGES.ASK_PLACEHOLDER}
          aria-describedby={NOTE_ID}
          onChange={(event) => {
            setQuestion(event.target.value);
            setValidationError(null);
          }}
          onKeyDown={handleKeyDown}
          disabled={ask.isPending}
        />
        <button type="submit" className="ask__send" disabled={ask.isPending}>
          {ask.isPending ? MESSAGES.ASK_SENDING : MESSAGES.ASK_SEND}
        </button>
      </form>
      {errorMessage && <StatusMessage error text={errorMessage} />}
      <p id={NOTE_ID} className="ask__note">{MESSAGES.ASK_NOTE}</p>
    </section>
  );
}
