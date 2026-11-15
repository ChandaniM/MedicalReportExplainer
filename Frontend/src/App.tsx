import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Steps } from './components/Steps';
import { ExplanationPage } from './features/explanation/ExplanationPage';
import { ReviewPage } from './features/review/ReviewPage';
import { UploadForm } from './features/upload/UploadForm';
import type { UploadedReport } from './types/report';

/** Shared query client. Uploads are not retried automatically, to avoid duplicate files. */
const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

/** Step number of the upload page in the stepper. */
const UPLOAD_STEP = 1;

/** Which page is showing: upload, then review (edit), then explanation. */
type View = { page: 'upload' } | { page: 'review'; report: UploadedReport } | { page: 'explanation'; report: UploadedReport };

/**
 * App root: upload page -> review page (edit and save) -> explanation page.
 * @returns The app tree
 */
export function App() {
  const [view, setView] = useState<View>({ page: 'upload' });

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
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <main className={view.page === 'upload' ? undefined : 'page--wide'}>{renderPage()}</main>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
