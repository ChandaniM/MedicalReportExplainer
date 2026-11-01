import type { TestStatus } from '@/types/report';

interface StatusDisplay {
  label: string;
  /** Shown beside the label so status never relies on color alone. */
  symbol: string;
  className: string;
}

/** How each backend status is displayed. The frontend never decides a status. */
export const STATUS_DISPLAY: Record<TestStatus, StatusDisplay> = {
  LOW: { label: 'Low', symbol: '↓', className: 'bg-status-warn-bg text-status-warn-fg' },
  NORMAL: { label: 'Normal', symbol: '✓', className: 'bg-status-ok-bg text-status-ok-fg' },
  HIGH: { label: 'High', symbol: '↑', className: 'bg-status-warn-bg text-status-warn-fg' },
  ABNORMAL: { label: 'Outside expected', symbol: '!', className: 'bg-status-warn-bg text-status-warn-fg' },
  CRITICAL: { label: 'See a doctor soon', symbol: '!!', className: 'bg-status-danger-bg text-status-danger-fg' },
  UNKNOWN: { label: 'Not compared', symbol: '?', className: 'bg-status-neutral-bg text-status-neutral-fg' },
};

/** Statuses that count towards "values need attention". */
export const ATTENTION_STATUSES: readonly TestStatus[] = ['LOW', 'HIGH', 'ABNORMAL', 'CRITICAL'];
