const STEPS = ['Upload', 'Review', 'Results'] as const;

export type Step = (typeof STEPS)[number];

/**
 * Shows where the user is in the three-step flow as a quiet line of step names.
 * @param props.current - The active step
 * @returns The step list
 */
export function ProgressSteps({ current }: { current: Step }) {
  const currentIndex = STEPS.indexOf(current);

  return (
    <ol aria-label="Progress" className="mb-8 flex items-center gap-3 text-sm">
      {STEPS.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isDone = index < currentIndex;
        return (
          <li key={step} aria-current={isCurrent ? 'step' : undefined} className="flex items-center gap-3">
            {index > 0 && <span aria-hidden="true" className="h-px w-6 bg-line-strong" />}
            <span className={isCurrent ? 'font-medium text-ink' : isDone ? 'text-ink-muted' : 'text-ink-muted/60'}>
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
