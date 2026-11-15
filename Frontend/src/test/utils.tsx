import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

/**
 * Renders a component inside a fresh query client with retries off.
 * @param ui - Element to render
 */
export function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/**
 * Stubs fetch with JSON responses, in order; the last one repeats.
 * @param responses - HTTP status and JSON body for each call
 * @returns The fetch mock
 */
export function mockFetch(...responses: { status: number; body: unknown }[]) {
  const fn = vi.fn(async () => {
    const next = responses.length > 1 ? responses.shift()! : responses[0]!;
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
