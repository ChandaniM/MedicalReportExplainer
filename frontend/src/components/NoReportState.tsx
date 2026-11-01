import Link from 'next/link';

import { BUTTON_BASE_CLASS, BUTTON_VARIANT_CLASSES } from '@/components/Button';
import { MESSAGES } from '@/constants/messages';
import { ROUTES } from '@/constants/routes';

/**
 * Empty state for pages opened without a report in memory.
 * @returns The message and a link back to upload
 */
export function NoReportState() {
  return (
    <section className="rounded-xl border border-line bg-surface p-6 text-center">
      <h1 className="text-xl font-bold">{MESSAGES.NO_REPORT_TITLE}</h1>
      <p className="mt-2 text-ink-muted">{MESSAGES.NO_REPORT_BODY}</p>
      <Link href={ROUTES.UPLOAD} className={`mt-4 ${BUTTON_BASE_CLASS} ${BUTTON_VARIANT_CLASSES.primary}`}>
        Upload a report
      </Link>
    </section>
  );
}
