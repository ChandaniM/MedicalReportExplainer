import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UploadForm } from './features/upload/UploadForm';

/** Shared query client. Uploads are not retried automatically, to avoid duplicate files. */
const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

/**
 * App root: wires providers and the error boundary around the upload form.
 * @returns The app tree
 */
export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <main>
          <UploadForm />
        </main>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
