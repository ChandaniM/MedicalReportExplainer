import { REPORT_STATUS } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useReportResult } from '../../hooks/useReportResult';

const JSON_INDENT = 2;

/**
 * Shows the JSON extracted from an uploaded report, or where it stands while it is being read.
 * @param props.reportId - Report id returned by the upload
 * @returns A status line, an error line, or the extracted JSON
 */
export function ReportResult({ reportId }: { reportId: string }) {
  const { data, error, timedOut } = useReportResult(reportId);

  if (error) return <Message error text={error.message} />;
  if (timedOut) return <Message error text={MESSAGES.ERROR_EXTRACTION_TIMEOUT} />;
  if (data?.status === REPORT_STATUS.FAILED) return <Message error text={MESSAGES.ERROR_EXTRACTION_FAILED} />;
  if (data?.status !== REPORT_STATUS.DONE) return <Message text={MESSAGES.READING} />;

  return (
    <pre className="result" aria-label={MESSAGES.EXTRACTED_LABEL} tabIndex={0}>
      {JSON.stringify(data.report.data, null, JSON_INDENT)}
    </pre>
  );
}

/**
 * One status or error line.
 * @param props.text - Text to show
 * @param props.error - Shows it as an error (announced right away) instead of a status
 * @returns The line
 */
function Message({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <p className={`message${error ? ' message--error' : ''}`} role={error ? 'alert' : 'status'}>
      {text}
    </p>
  );
}
