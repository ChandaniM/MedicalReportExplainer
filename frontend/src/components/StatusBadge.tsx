import { STATUS_DISPLAY } from '@/constants/status';
import type { TestStatus } from '@/types/report';

/**
 * Shows a test status with a symbol and word as well as color.
 * @param props.status - The status from the backend
 * @returns The badge
 */
export function StatusBadge({ status }: { status: TestStatus }) {
  const { label, symbol, className } = STATUS_DISPLAY[status];

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-semibold ${className}`}>
      <span aria-hidden="true">{symbol}</span>
      {label}
    </span>
  );
}
