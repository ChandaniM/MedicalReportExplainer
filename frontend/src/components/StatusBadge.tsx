import { STATUS_DISPLAY, STATUS_TONE_CLASSES } from '@/constants/status';
import type { TestStatus } from '@/types/report';

/**
 * Shows a test status as a small dot and a word, with an arrow where it helps.
 * @param props.status - The status from the backend
 * @returns The status label
 */
export function StatusBadge({ status }: { status: TestStatus }) {
  const { label, symbol, tone } = STATUS_DISPLAY[status];
  const classes = STATUS_TONE_CLASSES[tone];

  return (
    <span className={`inline-flex items-center gap-2 text-sm whitespace-nowrap ${classes.text}`}>
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${classes.dot}`} />
      {label}
      {symbol && <span aria-hidden="true">{symbol}</span>}
    </span>
  );
}
