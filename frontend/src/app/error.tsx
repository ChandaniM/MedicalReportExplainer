'use client';

import { Button } from '@/components/Button';
import { MESSAGES } from '@/constants/messages';

/**
 * Fallback shown when a page crashes while rendering.
 * @param props.retry - Re-renders the failed page
 * @returns The error screen
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section role="alert" className="rounded-xl border border-line bg-surface p-6 text-center">
      <p className="text-lg font-semibold">{MESSAGES.GENERIC_ERROR}</p>
      <Button onClick={retry} className="mt-4">
        Try again
      </Button>
    </section>
  );
}
