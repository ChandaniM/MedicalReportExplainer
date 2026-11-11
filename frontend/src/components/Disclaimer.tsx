import { MESSAGES } from '@/constants/messages';

/**
 * The mandatory medical disclaimer shown with every result. Kept quiet but always present.
 * @returns The disclaimer
 */
export function Disclaimer() {
  return (
    <p className="border-l-2 border-line-strong pl-4 text-sm text-ink-muted">
      {MESSAGES.DISCLAIMER}
    </p>
  );
}
