import { MESSAGES } from '@/constants/messages';
import type { AnalyzedTest } from '@/types/report';

/**
 * Urgent guidance for critical values, announced straight away to screen readers.
 * Clear and visible, but calm in tone so it informs rather than frightens.
 * @param props.tests - The tests the backend marked critical
 * @returns The banner, or nothing when there are none
 */
export function CriticalBanner({ tests }: { tests: AnalyzedTest[] }) {
  if (tests.length === 0) return null;

  return (
    <section role="alert" className="rounded-2xl bg-status-danger-bg px-6 py-5">
      <h2 className="text-xl text-status-danger-fg">{MESSAGES.CRITICAL_TITLE}</h2>
      <p className="mt-2">{MESSAGES.CRITICAL_BODY}</p>
      <ul className="mt-3 space-y-1">
        {tests.map((test) => (
          <li key={test.id} className="font-semibold text-status-danger-fg">
            {test.name}: <span className="tabular-nums">{test.value}</span> {test.unit}
          </li>
        ))}
      </ul>
    </section>
  );
}
