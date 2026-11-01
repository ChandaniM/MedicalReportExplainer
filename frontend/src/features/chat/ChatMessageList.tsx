import { CitationList } from '@/components/CitationList';
import type { ChatRole, Citation } from '@/types/report';

export interface DisplayMessage {
  id: string;
  role: ChatRole;
  content: string;
  citations: Citation[];
  refused: boolean;
}

/**
 * Conversation log, announced politely to screen readers as replies arrive.
 * @param props.messages - The messages to show
 * @param props.isWaiting - True while a reply is pending
 * @returns The log
 */
export function ChatMessageList({ messages, isWaiting }: { messages: DisplayMessage[]; isWaiting: boolean }) {
  if (messages.length === 0) {
    return (
      <p className="text-ink-muted">
        Ask about a value on your report, such as &quot;Why is my LDL high?&quot; or &quot;What does MCV mean?&quot;
      </p>
    );
  }

  return (
    <ul role="log" aria-live="polite" className="space-y-3">
      {messages.map((message) => (
        <li
          key={message.id}
          className={`rounded-lg px-4 py-3 ${
            message.role === 'user' ? 'ml-6 bg-primary-soft' : 'mr-6 border border-line bg-surface-muted'
          }`}
        >
          <span className="sr-only">{message.role === 'user' ? 'You said: ' : 'Assistant said: '}</span>
          <p className="whitespace-pre-wrap">{message.content}</p>
          {message.refused && (
            <p className="mt-1 text-sm font-semibold text-ink-muted">Only your doctor can answer this.</p>
          )}
          <CitationList citations={message.citations} />
        </li>
      ))}
      {isWaiting && <li className="text-ink-muted">Looking this up...</li>}
    </ul>
  );
}
