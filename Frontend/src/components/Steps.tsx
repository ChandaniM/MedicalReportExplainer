import { MESSAGES } from '../constants/messages';

/** The three steps of the app, in order. */
const STEPS = [MESSAGES.STEP_UPLOAD, MESSAGES.STEP_REVIEW, MESSAGES.STEP_EXPLANATION];

/**
 * Progress stepper: Upload -> Review -> Explanation. Done steps show a check,
 * the current step is filled, later steps are grey.
 * @param props.current - Current step, 1-based (1 = Upload, 2 = Review, 3 = Explanation)
 * @param props.centered - Centers the steps (used on the upload page)
 * @returns The stepper
 */
export function Steps({ current, centered = false }: { current: number; centered?: boolean }) {
  return (
    <ol className={`steps${centered ? ' steps--centered' : ''}`} aria-label={MESSAGES.STEPS_LABEL}>
      {STEPS.map((label, index) => {
        const number = index + 1;
        const state = number < current ? 'done' : number === current ? 'current' : 'next';
        return (
          <li key={label} className={`steps__item steps__item--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="steps__dot" aria-hidden="true">{state === 'done' ? '✓' : number}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}
