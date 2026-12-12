import { MESSAGES } from '../constants/messages';
import type { ExplanationSource } from '../types/explanation';

/**
 * "Sources" line: the trusted pages an explanation or answer is based on, each a link to the
 * original page, with the credit the source requires (e.g. MedlinePlus).
 * @param props.sources - Sources to list
 * @returns The list, or nothing when there are no sources
 */
export function SourceList({ sources }: { sources: ExplanationSource[] }) {
  if (sources.length === 0) return null;
  const pages = [...new Map(sources.map((source) => [source.url, source])).values()];
  const credits = [...new Set(sources.map((source) => source.attribution))];

  return (
    <div className="sources">
      <span className="sources__label">{MESSAGES.SOURCES}:</span>{' '}
      {pages.map((source, index) => (
        <span key={source.url}>
          {index > 0 && ', '}
          <a href={source.url} target="_blank" rel="noopener noreferrer">
            {source.title}
          </a>
        </span>
      ))}
      <span className="sources__credit"> · {credits.join(' · ')}</span>
    </div>
  );
}
