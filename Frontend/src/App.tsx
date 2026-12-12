import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountBar } from './components/AccountBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ErrorCard, LoadingCard } from './components/StateCard';
import { Steps } from './components/Steps';
import { AUTH_QUERY_KEY, HTTP_UNAUTHORIZED } from './constants/api';
import { MESSAGES } from './constants/messages';
import { AuthPage } from './features/auth/AuthPage';
import { ExplanationPage } from './features/explanation/ExplanationPage';
import { ReviewPage } from './features/review/ReviewPage';
import { UploadForm } from './features/upload/UploadForm';
import { useCurrentUser } from './hooks/useAuth';
import { ApiError } from './services/apiClient';
import type { UploadedReport } from './types/report';

/**
 * When any call answers 401 (the session expired or was cleared), forget the user, so the
 * login page shows instead of an error.
 * @param error - Error from a query or mutation
 */
function handleUnauthorized(error: unknown): void {
  if (error instanceof ApiError && error.status === HTTP_UNAUTHORIZED) queryClient.setQueryData([AUTH_QUERY_KEY], null);
}

/** Shared query client. Uploads are not retried automatically, to avoid duplicate files. Exported for tests. */
export const queryClient = new QueryClient({
  defaultOptions: { mutations: { retry: false } },
  queryCache: new QueryCache({ onError: handleUnauthorized }),
  mutationCache: new MutationCache({ onError: handleUnauthorized }),
});

/** Step number of the upload page in the stepper. */
const UPLOAD_STEP = 1;

/** Which page is showing: upload, then review (edit), then explanation. */
type View = { page: 'upload' } | { page: 'review'; report: UploadedReport } | { page: 'explanation'; report: UploadedReport };

/**
 * App root: providers around the app.
 * @returns The app tree
 */
export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AppContent />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

/**
 * Login first; once logged in: upload page -> review page (edit and save) -> explanation page.
 * @returns The current page
 */
function AppContent() {
  const user = useCurrentUser();
  const [view, setView] = useState<View>({ page: 'upload' });

  if (user.isPending) {
    return (
      <main>
        <LoadingCard title={MESSAGES.AUTH_CHECKING} hint={MESSAGES.AUTH_CHECKING_HINT} />
      </main>
    );
  }
  if (user.error) {
    return (
      <main>
        <ErrorCard text={user.error.message} />
      </main>
    );
  }
  if (!user.data) {
    return (
      <main>
        <AuthPage />
      </main>
    );
  }

  /** Renders the current page. */
  const renderPage = () => {
    switch (view.page) {
      case 'upload':
        return (
          <div className="upload-page">
            <Steps current={UPLOAD_STEP} centered />
            <UploadForm onUploaded={(report) => setView({ page: 'review', report })} />
          </div>
        );
      case 'review':
        return (
          <ReviewPage
            report={view.report}
            onBack={() => setView({ page: 'upload' })}
            onExplained={() => setView({ page: 'explanation', report: view.report })}
          />
        );
      case 'explanation':
        return <ExplanationPage report={view.report} onEdit={() => setView({ page: 'review', report: view.report })} />;
    }
  };

  return (
    <main className={view.page === 'upload' ? undefined : 'page--wide'}>
      <AccountBar user={user.data} onLoggedOut={() => setView({ page: 'upload' })} />
      {renderPage()}
    </main>
  );
}
