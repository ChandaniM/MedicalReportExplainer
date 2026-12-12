import { PageHeader } from '../../components/PageHeader';
import { ErrorCard, LoadingCard } from '../../components/StateCard';
import { REPORT_STATUS } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useReportResult } from '../../hooks/useReportResult';
import type { UploadedReport } from '../../types/report';
import { ReportEditor } from './ReportEditor';

const TITLE_ID = 'review-title';
const REVIEW_STEP = 2;

interface ReviewPageProps {
  /** The report that was just uploaded. */
  report: UploadedReport;
  /** Goes back to the upload page. */
  onBack: () => void;
  /** Moves to the explanation page once the explanation has been started. */
  onExplained: () => void;
}

/**
 * Second page: waits for the extracted JSON, then shows it as an editable form.
 * @returns The review page
 */
export function ReviewPage({ report, onBack, onExplained }: ReviewPageProps) {
  const { data, error, timedOut } = useReportResult(report.id);

  /** Picks what to show below the header for the current state. */
  const renderContent = () => {
    if (error) return <ErrorCard text={error.message} />;
    if (timedOut) return <ErrorCard text={MESSAGES.ERROR_EXTRACTION_TIMEOUT} />;
    if (data?.status === REPORT_STATUS.FAILED) return <ErrorCard text={MESSAGES.ERROR_EXTRACTION_FAILED} />;
    if (data?.status !== REPORT_STATUS.DONE) return <LoadingCard title={MESSAGES.READING} hint={MESSAGES.READING_HINT} />;
    return <ReportEditor reportId={report.id} initialData={data.report.data} onExplained={onExplained} />;
  };

  return (
    <section className="review" aria-labelledby={TITLE_ID}>
      <PageHeader
        title={MESSAGES.REVIEW_TITLE}
        titleId={TITLE_ID}
        fileName={report.originalName}
        step={REVIEW_STEP}
        actionLabel={MESSAGES.UPLOAD_ANOTHER}
        onAction={onBack}
      />
      {renderContent()}
    </section>
  );
}
