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

/** A fake response: HTTP status and JSON body. */
type FakeResponse = { status: number; body: unknown };

/**
 * Stubs fetch by route: each key is "METHOD /path-suffix" and maps to responses given in
 * order (the last one repeats). Unknown routes fail the test loudly.
 * @param routes - Responses per route, e.g. { 'GET /explanation': [...] }
 * @returns The fetch mock
 */
export function mockRoutes(routes: Record<string, FakeResponse[]>) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const key = Object.keys(routes).find((route) => {
      const [routeMethod, suffix] = route.split(' ');
      return routeMethod === method && url.endsWith(suffix!);
    });
    if (!key) throw new Error(`No mock for ${method} ${url}`);
    const queue = routes[key]!;
    const next = queue.length > 1 ? queue.shift()! : queue[0]!;
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
