import { TEST_STATUS } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import type { TestStatus } from '../../types/explanation';

const STATUS_LABELS: Record<TestStatus, string> = {
  [TEST_STATUS.NORMAL]: MESSAGES.STATUS_NORMAL,
  [TEST_STATUS.HIGH]: MESSAGES.STATUS_HIGH,
  [TEST_STATUS.LOW]: MESSAGES.STATUS_LOW,
  [TEST_STATUS.ABNORMAL]: MESSAGES.STATUS_ABNORMAL,
  [TEST_STATUS.UNKNOWN]: MESSAGES.STATUS_UNKNOWN,
};

/**
 * Small coloured label for a test status (Normal, High, Low, Abnormal, Not checked).
 * @param props.status - Test status
 * @param props.sensitive - True for a sensitive result: shows "Talk to your doctor" instead
 * @returns The badge
 */
export function StatusBadge({ status, sensitive = false }: { status: TestStatus; sensitive?: boolean }) {
  // Sensitive results (HIV, pregnancy, cancer markers, ...) get a calm, neutral label instead of a status.
  if (sensitive) return <span className="badge badge--sensitive">{MESSAGES.SENSITIVE_BADGE}</span>;
  return <span className={`badge badge--${status}`}>{STATUS_LABELS[status]}</span>;
}
