import { Steps } from './Steps';

interface PageHeaderProps {
  /** Page heading. */
  title: string;
  /** Id for the heading, so the page section can be labelled by it. */
  titleId: string;
  /** Name of the uploaded file. */
  fileName: string;
  /** Current step, 1-based (2 = Review, 3 = Explanation). */
  step: number;
  /** Text of the button on the right. */
  actionLabel: string;
  /** Called when the button is clicked. */
  onAction: () => void;
}

/**
 * Header for the review and explanation pages: progress steps, the page title, the file
 * name, and one secondary action button.
 * @returns The header
 */
export function PageHeader({ title, titleId, fileName, step, actionLabel, onAction }: PageHeaderProps) {
  return (
    <header className="page-header">
      <Steps current={step} />

      <div className="page-header__row">
        <div className="page-header__text">
          <h1 id={titleId} className="review__title">{title}</h1>
          <p className="file-chip">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16">
              <path
                d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7l-4-4Zm0 0v4h4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
            <span>{fileName}</span>
          </p>
        </div>
        <button type="button" className="button-secondary" onClick={onAction}>
          {actionLabel}
        </button>
      </div>
    </header>
  );
}
