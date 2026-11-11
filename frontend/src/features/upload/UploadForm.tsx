'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';

import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { FilePreview } from '@/components/FilePreview';
import { MESSAGES } from '@/constants/messages';
import { ROUTES } from '@/constants/routes';
import { useReportSession } from '@/context/ReportSessionContext';
import { useUploadReport } from '@/hooks/useReportMutations';
import { getErrorMessage } from '@/services/apiClient';
import { formatBytes } from '@/utils/formatBytes';

import { FileDropzone } from './FileDropzone';
import { uploadSchema, type UploadValues } from './uploadSchema';

/**
 * Lets the user pick a report, preview it, consent, and upload it for reading.
 * @returns The upload form
 */
export function UploadForm() {
  const router = useRouter();
  const { startReport } = useReportSession();
  const upload = useUploadReport();
  const {
    control,
    register,
    reset,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UploadValues>({ resolver: zodResolver(uploadSchema), defaultValues: { consent: false } });
  const file = useWatch({ control, name: 'file' });

  /** Stores a chosen file and validates it straight away. */
  const handleFileSelect = (selected: File) => {
    setValue('file', selected, { shouldValidate: true, shouldDirty: true });
  };

  /**
   * Uploads the file, then moves to the review step. The form is reset because Next.js
   * keeps this page mounted, and it must not still show the file after a delete.
   */
  const onSubmit = async (values: UploadValues) => {
    try {
      const report = await upload.mutateAsync(values.file);
      startReport(values.file, report);
      reset();
      router.push(ROUTES.REVIEW);
    } catch {
      // The error is shown below via the mutation's `error` state.
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-8">
      <FileDropzone onSelect={handleFileSelect} error={errors.file?.message} disabled={isSubmitting} />

      {file && !errors.file && (
        <div>
          <p className="mb-3 text-sm text-ink-muted">
            {file.name} ({formatBytes(file.size)})
          </p>
          <FilePreview file={file} />
        </div>
      )}

      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            {...register('consent')}
            aria-invalid={Boolean(errors.consent)}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          <span className="text-ink-muted">{MESSAGES.CONSENT_LABEL}</span>
        </label>
        {errors.consent && (
          <p role="alert" className="mt-1.5 pl-7 text-sm text-status-danger-fg">
            {errors.consent.message}
          </p>
        )}
      </div>

      {upload.error && <ErrorNotice message={getErrorMessage(upload.error)} />}

      <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
        {isSubmitting ? 'Reading your report...' : 'Read my report'}
      </Button>
    </form>
  );
}
