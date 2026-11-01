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
    <div className="mt-3 text-sm">
      <p className="font-semibold">Sources</p>
      <ul>
        {safeCitations.map((citation) => (
          <li key={citation.url}>
            <a href={citation.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
              {citation.title}
            </a>{' '}
            <span className="text-ink-muted">({citation.source})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
