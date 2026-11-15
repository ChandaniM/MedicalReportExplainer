/** How many placeholder rows the loading card shows. */
const SKELETON_ROWS = 3;

/**
 * Card shown while the backend is working: a spinner, a title, a hint, and soft
 * placeholder bars hinting at the content that is coming.
 * @param props.title - What is happening, e.g. "Reading your report"
 * @param props.hint - How long it takes or what is being done
 * @returns The loading card (announced politely to screen readers)
 */
export function LoadingCard({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="state-card" role="status" aria-live="polite">
      <div className="state-card__head">
        <span className="spinner" aria-hidden="true" />
        <div>
          <p className="state-card__title">{title}</p>
          <p className="state-card__hint">{hint}</p>
        </div>
      </div>
      <div className="skeleton" aria-hidden="true">
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <div key={row} className="skeleton__row">
            <span className="skeleton__bar skeleton__bar--label" />
            <span className="skeleton__bar" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Card shown when something went wrong while waiting for the backend.
 * @param props.text - What went wrong and what to do
 * @returns The error card (announced right away to screen readers)
 */
export function ErrorCard({ text }: { text: string }) {
  return (
    <div className="state-card state-card--error" role="alert">
      <div className="state-card__head">
        <svg className="state-card__icon" aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 7.5v5.5M12 16.5h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <p className="state-card__title">{text}</p>
      </div>
    </div>
  );
}
