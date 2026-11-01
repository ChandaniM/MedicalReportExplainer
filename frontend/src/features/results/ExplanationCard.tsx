import { CitationList } from '@/components/CitationList';
import { StatusBadge } from '@/components/StatusBadge';
import { MESSAGES } from '@/constants/messages';
import type { Explanation } from '@/types/report';
import { isGrounded } from '@/utils/analysis';

/**
 * Plain-language explanation of one flagged test. An explanation with no source is
 * replaced by the "not enough information" message, whatever text it contains.
 * @param props.explanation - The explanation from the backend
 * @returns The card
 */
export function ExplanationCard({ explanation }: { explanation: Explanation }) {
  const { testName, status, whatItMeasures, whatItCanMean, commonCauses, citations } = explanation;

  return (
    <article className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{testName}</h3>
        <StatusBadge status={status} />
      </div>

      {isGrounded(explanation) ? (
        <>
          <h4 className="mt-3 font-semibold">What it measures</h4>
          <p>{whatItMeasures}</p>
          <h4 className="mt-3 font-semibold">What this result can mean</h4>
          <p>{whatItCanMean}</p>
          {commonCauses.length > 0 && (
            <>
              <h4 className="mt-3 font-semibold">Common causes</h4>
              <ul className="list-inside list-disc">
                {commonCauses.map((cause) => (
                  <li key={cause}>{cause}</li>
                ))}
              </ul>
            </>
          )}
          <CitationList citations={citations} />
        </>
      ) : (
        <p className="mt-3 text-ink-muted">{MESSAGES.NOT_ENOUGH_INFORMATION}</p>
      )}
    </article>
  );
}
