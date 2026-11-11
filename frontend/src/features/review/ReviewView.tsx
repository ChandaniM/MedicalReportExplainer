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
      <h1 className="text-4xl">Check what we read</h1>
      <p className="mt-4 max-w-xl text-lg text-ink-muted">
        Machines misread things sometimes. Take a minute to compare these with your report and fix anything that
        looks off.
      </p>

      {report.warnings.length > 0 && (
        <ul role="status" className="mt-8 space-y-1 border-l-2 border-status-warn-fg pl-4 text-status-warn-fg">
          {report.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      {file && (
        <details className="group mt-8">
          <summary className="cursor-pointer text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
            <span className="group-open:hidden">Show my report</span>
            <span className="hidden group-open:inline">Hide my report</span>
          </summary>
          <div className="mt-4">
            <FilePreview file={file} />
          </div>
        </details>
      )}

      <div className="mt-10">
        <ReviewForm key={report.reportId} report={report} />
      </div>
    </>
  );
}
