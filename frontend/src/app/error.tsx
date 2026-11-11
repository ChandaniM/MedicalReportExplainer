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
    <section role="alert" className="py-10">
      <h1 className="text-3xl">{MESSAGES.GENERIC_ERROR}</h1>
      <Button onClick={retry} className="mt-8">
        Try again
      </Button>
    </section>
  );
}
