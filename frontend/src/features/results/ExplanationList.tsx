import { MESSAGES } from '@/constants/messages';
import type { Explanation } from '@/types/report';
import { isGrounded } from '@/utils/analysis';

import { ExplanationCard } from './ExplanationCard';

/**
 * Shows grounded explanations in full, and gathers every explanation without a trusted
 * source into one short note, so the same "not enough information" line is not repeated.
 * Unsourced text is never shown, whatever the backend sent.
 * @param props.explanations - Explanations from the backend
 * @returns The explanations section
 */
export function ExplanationList({ explanations }: { explanations: Explanation[] }) {
  const grounded = explanations.filter(isGrounded);
  const ungrounded = explanations.filter((explanation) => !isGrounded(explanation));
  const fallbackMessage = ungrounded.length === 1 ? MESSAGES.NOT_ENOUGH_INFORMATION : MESSAGES.NOT_ENOUGH_INFORMATION_MANY;

  return (
    <section aria-labelledby="explanations">
      <h2 id="explanations" className="mb-8 text-3xl">What these results mean</h2>
      <div>
        {grounded.map((explanation) => (
          <ExplanationCard key={explanation.testId} explanation={explanation} />
        ))}
      </div>

      {ungrounded.length > 0 && (
        <div className={grounded.length > 0 ? 'mt-2 border-t border-line pt-8' : ''}>
          <p className="font-medium">{ungrounded.map((explanation) => explanation.testName).join(', ')}</p>
          <p className="mt-1 text-ink-muted">{fallbackMessage}</p>
        </div>
      )}
    </section>
  );
}
