'use client';

import { FilePreview } from '@/components/FilePreview';
import { NoReportState } from '@/components/NoReportState';
import { ProgressSteps } from '@/components/ProgressSteps';
import { useReportSession } from '@/context/ReportSessionContext';

import { ReviewForm } from './ReviewForm';

/**
 * The review step: the report beside its editable values.
 * @returns The review screen, or an empty state when no report is loaded
 */
export function ReviewView() {
  const { file, report } = useReportSession();
  if (!report) return <NoReportState />;

  return (
    <>
      <ProgressSteps current="Review" />
      <h1 className="text-2xl font-bold">Check what we read</h1>
      <p className="mt-1 mb-4 text-ink-muted">
        Compare each value with your report and fix anything that looks wrong.
      </p>

      {report.warnings.length > 0 && (
        <ul role="status" className="mb-4 rounded-lg bg-status-warn-bg px-4 py-3 text-status-warn-fg">
          {report.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      {file && (
        <details className="mb-4">
          <summary className="cursor-pointer font-semibold text-primary">Show my report</summary>
          <div className="mt-3">
            <FilePreview file={file} />
          </div>
        </details>
      )}

      <ReviewForm key={report.reportId} report={report} />
    </>
  );
}
