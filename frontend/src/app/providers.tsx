'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { ReportSessionProvider } from '@/context/ReportSessionContext';

/**
 * Client-side providers shared by every page.
 * @param props.children - The page tree
 * @returns The wrapped tree
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ReportSessionProvider>{children}</ReportSessionProvider>
    </QueryClientProvider>
  );
}
