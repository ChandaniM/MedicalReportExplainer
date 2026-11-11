'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { BUTTON_BASE_CLASS, BUTTON_VARIANT_CLASSES, Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { MESSAGES } from '@/constants/messages';
import { ROUTES } from '@/constants/routes';
import { useReportSession } from '@/context/ReportSessionContext';
import { useDeleteReport } from '@/hooks/useReportMutations';
import { getErrorMessage } from '@/services/apiClient';

/**
 * Lets the user go back to edit values, or delete the report and start over.
 * Local data is only cleared once the server confirms the deletion.
 * @param props.reportId - The current report
 * @returns The action row
 */
export function ResultsActions({ reportId }: { reportId: string }) {
  const router = useRouter();
  const { clearSession } = useReportSession();
  const deleteReport = useDeleteReport();

  /** Deletes the report after confirmation, then returns to upload. */
  const handleDelete = async () => {
    if (!window.confirm(MESSAGES.DELETE_CONFIRM)) return;
    try {
      await deleteReport.mutateAsync(reportId);
      clearSession();
      router.push(ROUTES.UPLOAD);
    } catch {
      // The error is shown below via the mutation's `error` state.
    }
  };

  return (
    <div className="space-y-4 border-t border-line pt-8">
      {deleteReport.error && <ErrorNotice message={getErrorMessage(deleteReport.error)} />}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href={ROUTES.REVIEW} className={`${BUTTON_BASE_CLASS} ${BUTTON_VARIANT_CLASSES.secondary}`}>
          Edit values
        </Link>
        <Button variant="danger" className="text-sm" onClick={handleDelete} disabled={deleteReport.isPending}>
          {deleteReport.isPending ? 'Deleting...' : 'Delete report and start over'}
        </Button>
      </div>
    </div>
  );
}
