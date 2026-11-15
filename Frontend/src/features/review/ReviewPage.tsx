import { StatusMessage } from '../../components/StatusMessage';
import { REPORT_STATUS } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useReportResult } from '../../hooks/useReportResult';
import type { UploadedReport } from '../../types/report';
import { ReportEditor } from './ReportEditor';

const TITLE_ID = 'review-title';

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
    if (error) return <StatusMessage error text={error.message} />;
    if (timedOut) return <StatusMessage error text={MESSAGES.ERROR_EXTRACTION_TIMEOUT} />;
    if (data?.status === REPORT_STATUS.FAILED) return <StatusMessage error text={MESSAGES.ERROR_EXTRACTION_FAILED} />;
    if (data?.status !== REPORT_STATUS.DONE) return <StatusMessage text={MESSAGES.READING} />;
    return <ReportEditor reportId={report.id} initialData={data.report.data} onExplained={onExplained} />;
  };

  return (
    <section className="review" aria-labelledby={TITLE_ID}>
      <header className="review__header">
        <div>
          <h1 id={TITLE_ID} className="review__title">{MESSAGES.REVIEW_TITLE}</h1>
          <p className="review__file">{report.originalName}</p>
        </div>
        <button type="button" className="button-secondary" onClick={onBack}>
          {MESSAGES.UPLOAD_ANOTHER}
        </button>
      </header>
      {renderContent()}
    </section>
  );
}
