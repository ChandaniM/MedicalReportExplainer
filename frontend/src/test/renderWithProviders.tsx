import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';

import { ReportSessionProvider } from '@/context/ReportSessionContext';

/**
 * Renders a component with the app's providers and a fresh query client.
 * @param ui - The element to render
 * @returns The Testing Library render result
 */
export function renderWithProviders(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ReportSessionProvider>{ui}</ReportSessionProvider>
    </QueryClientProvider>,
  );
}
