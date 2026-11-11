import type { TestStatus } from '@/types/report';

type StatusTone = 'calm' | 'attention' | 'critical' | 'neutral';

interface StatusDisplay {
  label: string;
  /** Shown beside the label so status never relies on color alone. */
  symbol: string;
  tone: StatusTone;
}

/** How each backend status is displayed. The frontend never decides a status. */
export const STATUS_DISPLAY: Record<TestStatus, StatusDisplay> = {
  LOW: { label: 'Low', symbol: '↓', tone: 'attention' },
  NORMAL: { label: 'In range', symbol: '', tone: 'calm' },
  HIGH: { label: 'High', symbol: '↑', tone: 'attention' },
  ABNORMAL: { label: 'Not as expected', symbol: '', tone: 'attention' },
  CRITICAL: { label: 'See a doctor soon', symbol: '!', tone: 'critical' },
  UNKNOWN: { label: 'Not compared', symbol: '', tone: 'neutral' },
};

/** Text and dot colors per tone. Color only appears where it carries meaning. */
export const STATUS_TONE_CLASSES: Record<StatusTone, { text: string; dot: string }> = {
  calm: { text: 'text-ink-muted', dot: 'bg-status-ok-fg' },
  attention: { text: 'text-status-warn-fg font-medium', dot: 'bg-status-warn-fg' },
  critical: { text: 'text-status-danger-fg font-semibold', dot: 'bg-status-danger-fg' },
  neutral: { text: 'text-ink-muted', dot: 'bg-line-strong' },
};

/** Statuses that count towards "values need attention". */
export const ATTENTION_STATUSES: readonly TestStatus[] = ['LOW', 'HIGH', 'ABNORMAL', 'CRITICAL'];
