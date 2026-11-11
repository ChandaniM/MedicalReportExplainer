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
 * Conversation log, announced politely to screen readers as replies arrive. The user's
 * questions sit on the right in a soft bubble; answers read as plain text.
 * @param props.messages - The messages to show
 * @param props.isWaiting - True while a reply is pending
 * @returns The log
 */
export function ChatMessageList({ messages, isWaiting }: { messages: DisplayMessage[]; isWaiting: boolean }) {
  if (messages.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        Ask about a value on your report, such as &quot;Why is my LDL high?&quot; or &quot;What does MCV mean?&quot;
      </p>
    );
  }

  return (
    <ul role="log" aria-live="polite" className="space-y-5">
      {messages.map((message) =>
        message.role === 'user' ? (
          <li key={message.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-surface-muted px-4 py-2.5">
            <span className="sr-only">You said: </span>
            <p className="whitespace-pre-wrap">{message.content}</p>
          </li>
        ) : (
          <li key={message.id} className="max-w-[92%]">
            <span className="sr-only">Assistant said: </span>
            <p className="whitespace-pre-wrap">{message.content}</p>
            {message.refused && <p className="mt-1 text-sm text-ink-muted">Only your doctor can answer this.</p>}
            <CitationList citations={message.citations} />
          </li>
        ),
      )}
      {isWaiting && <li className="text-sm text-ink-muted">Looking this up…</li>}
    </ul>
  );
}
