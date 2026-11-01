'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useFieldArray, useForm } from 'react-hook-form';

import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { ROUTES } from '@/constants/routes';
import { useReportSession } from '@/context/ReportSessionContext';
import { useAnalyzeReport } from '@/hooks/useReportMutations';
import { getErrorMessage } from '@/services/apiClient';
import type { ExtractedReport } from '@/types/report';

import { reviewSchema, type ReviewValues } from './reviewSchema';
import { ReviewTestRow } from './ReviewTestRow';

/**
 * Lets the user correct extracted values before analysis. Render it with
 * `key={report.reportId}`: Next.js keeps hidden pages mounted, so without the key a
 * new upload would show the previous report's form values.
 * @param props.report - The extracted report
 * @returns The review form
 */
export function ReviewForm({ report }: { report: ExtractedReport }) {
  const router = useRouter();
  const { saveAnalysis } = useReportSession();
  const analyze = useAnalyzeReport();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ReviewValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { tests: report.tests, confirmed: false },
  });
  // The default key name is `id`, which would overwrite each test's own id.
  const { fields, append, remove } = useFieldArray({ control, name: 'tests', keyName: 'fieldKey' });

  /** Adds an empty row for a test the extraction missed. */
  const addTest = () => {
    append({ id: crypto.randomUUID(), name: '', value: '', unit: '', referenceRange: '' });
  };

  /** Sends the reviewed values for analysis, then moves to the results step. */
  const onSubmit = async (values: ReviewValues) => {
    try {
      const analysis = await analyze.mutateAsync({ reportId: report.reportId, tests: values.tests });
      saveAnalysis(analysis);
      router.push(ROUTES.RESULTS);
    } catch {
      // The error is shown below via the mutation's `error` state.
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {fields.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-ink-muted">
          No tests were found in this report. Add them by hand, or try a clearer photo.
        </p>
      ) : (
        <ul className="space-y-3">
          {fields.map((field, index) => (
            <ReviewTestRow
              key={field.fieldKey}
              index={index}
              register={register}
              errors={errors}
              onRemove={() => remove(index)}
            />
          ))}
        </ul>
      )}
      {errors.tests?.root?.message && <ErrorNotice message={errors.tests.root.message} />}
      {errors.tests?.message && <ErrorNotice message={errors.tests.message} />}

      <Button variant="secondary" onClick={addTest}>
        Add a test
      </Button>

      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            {...register('confirmed')}
            aria-invalid={Boolean(errors.confirmed)}
            className="mt-1 size-5 shrink-0 accent-primary"
          />
          <span>I have checked these values against my report.</span>
        </label>
        {errors.confirmed && (
          <p role="alert" className="mt-1 text-sm text-status-danger-fg">
            {errors.confirmed.message}
          </p>
        )}
      </div>

      {analyze.error && <ErrorNotice message={getErrorMessage(analyze.error)} />}

      <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
        {isSubmitting ? 'Checking your results...' : 'Explain my results'}
      </Button>
    </form>
  );
}
