import { CitationList } from '@/components/CitationList';
import { StatusBadge } from '@/components/StatusBadge';
import type { Explanation } from '@/types/report';

const LABEL_CLASS = 'mt-5 text-sm text-ink-muted';

/**
 * Plain-language explanation of one flagged test. Only render grounded explanations;
 * `ExplanationList` handles the ones with no source.
 * @param props.explanation - A grounded explanation from the backend
 * @returns The explanation
 */
export function ExplanationCard({ explanation }: { explanation: Explanation }) {
  const { testName, status, whatItMeasures, whatItCanMean, commonCauses, citations } = explanation;

  return (
    <article className="border-t border-line py-8 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-2xl">{testName}</h3>
        <StatusBadge status={status} />
      </div>

      <h4 className={LABEL_CLASS}>What it measures</h4>
      <p className="mt-1">{whatItMeasures}</p>
      <h4 className={LABEL_CLASS}>What this result can mean</h4>
      <p className="mt-1">{whatItCanMean}</p>
      {commonCauses.length > 0 && (
        <>
          <h4 className={LABEL_CLASS}>Common causes</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 marker:text-line-strong">
            {commonCauses.map((cause) => (
              <li key={cause}>{cause}</li>
            ))}
          </ul>
        </>
      )}
      <CitationList citations={citations} />
    </article>
  );
}
