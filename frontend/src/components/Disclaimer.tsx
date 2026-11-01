import { MESSAGES } from '@/constants/messages';

/**
 * The mandatory medical disclaimer shown with every result.
 * @returns The disclaimer
 */
export function Disclaimer() {
  return (
    <p className="rounded-lg border border-line bg-surface-muted px-4 py-3 text-sm text-ink-muted">
      <strong className="text-ink">Important: </strong>
      {MESSAGES.DISCLAIMER}
    </p>
  );
}
