import { MESSAGES } from '@/constants/messages';
import type { AnalyzedTest } from '@/types/report';

/**
 * Urgent guidance for critical values, announced straight away to screen readers.
 * @param props.tests - The tests the backend marked critical
 * @returns The banner, or nothing when there are none
 */
export function CriticalBanner({ tests }: { tests: AnalyzedTest[] }) {
  if (tests.length === 0) return null;

  return (
    <section role="alert" className="rounded-xl border-2 border-status-danger-fg bg-status-danger-bg p-4 text-status-danger-fg">
      <h2 className="text-lg font-bold">{MESSAGES.CRITICAL_TITLE}</h2>
      <p className="mt-1">{MESSAGES.CRITICAL_BODY}</p>
      <ul className="mt-2 list-inside list-disc font-semibold">
        {tests.map((test) => (
          <li key={test.id}>
            {test.name}: {test.value} {test.unit}
          </li>
        ))}
      </ul>
    </section>
  );
}
