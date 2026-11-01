import { config } from '@/config';
import { MESSAGES } from '@/constants/messages';

/**
 * Warns on every page that demo mode is showing sample data, so sample results can
 * never be mistaken for the user's own report.
 * @returns The banner, or nothing when demo mode is off
 */
export function DemoBanner() {
  if (!config.useMockApi) return null;

  return (
    <p className="bg-status-warn-bg px-4 py-2 text-center text-sm font-semibold text-status-warn-fg">
      {MESSAGES.DEMO_MODE}
    </p>
  );
}
