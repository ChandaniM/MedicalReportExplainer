const STEPS = ['Upload', 'Review', 'Results'] as const;

export type Step = (typeof STEPS)[number];

/**
 * Shows where the user is in the three-step flow.
 * @param props.current - The active step
 * @returns The step list
 */
export function ProgressSteps({ current }: { current: Step }) {
  return (
    <ol aria-label="Progress" className="mb-6 flex gap-2 text-sm">
      {STEPS.map((step, index) => {
        const isCurrent = step === current;
        return (
          <li
            key={step}
            aria-current={isCurrent ? 'step' : undefined}
            className={`rounded-full px-3 py-1 font-semibold ${
              isCurrent ? 'bg-primary text-white' : 'bg-surface-muted text-ink-muted'
            }`}
          >
            {index + 1}. {step}
          </li>
        );
      })}
    </ol>
  );
}
