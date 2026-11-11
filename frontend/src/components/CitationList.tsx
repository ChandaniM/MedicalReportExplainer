import type { Citation } from '@/types/report';
import { getSafeCitations } from '@/utils/analysis';

/**
 * Lists sources as external links.
 * @param props.citations - The citations from the API
 * @returns The list, or nothing when there are no usable citations
 */
export function CitationList({ citations }: { citations: Citation[] }) {
  const safeCitations = getSafeCitations(citations);
  if (safeCitations.length === 0) return null;

  return (
    <div className="mt-4 text-sm text-ink-muted">
      <span>Source: </span>
      <ul className="inline">
        {safeCitations.map((citation, index) => (
          <li key={citation.url} className="inline">
            {index > 0 && ', '}
            <a
              href={citation.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
            >
              {citation.title}
            </a>{' '}
            ({citation.source})
          </li>
        ))}
      </ul>
    </div>
  );
}
