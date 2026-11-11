import type { FieldErrors, UseFormRegister } from 'react-hook-form';

import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';

import type { ReviewValues } from './reviewSchema';

interface ReviewTestRowProps {
  index: number;
  register: UseFormRegister<ReviewValues>;
  errors: FieldErrors<ReviewValues>;
  onRemove: () => void;
}

/**
 * Editable row for one extracted test.
 * @param props.index - The row's position in the form array
 * @param props.register - react-hook-form register function
 * @param props.errors - The form's validation errors
 * @param props.onRemove - Removes this row
 * @returns The row
 */
export function ReviewTestRow({ index, register, errors, onRemove }: ReviewTestRowProps) {
  const rowErrors = errors.tests?.[index];
  const rowNumber = index + 1;

  return (
    <li className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line py-5 first:border-t-0 first:pt-0 sm:grid-cols-[2fr_1fr_1fr_1.5fr_auto] sm:items-start">
      <TextField
        id={`tests.${index}.name`}
        label="Test"
        error={rowErrors?.name?.message}
        className="col-span-2 sm:col-span-1"
        {...register(`tests.${index}.name`)}
      />
      <TextField
        id={`tests.${index}.value`}
        label="Result"
        error={rowErrors?.value?.message}
        {...register(`tests.${index}.value`)}
      />
      <TextField
        id={`tests.${index}.unit`}
        label="Unit"
        error={rowErrors?.unit?.message}
        {...register(`tests.${index}.unit`)}
      />
      <TextField
        id={`tests.${index}.referenceRange`}
        label="Normal range"
        error={rowErrors?.referenceRange?.message}
        className="col-span-2 sm:col-span-1"
        {...register(`tests.${index}.referenceRange`)}
      />
      <div className="col-span-2 sm:col-span-1 sm:self-end sm:pb-2.5">
        <Button variant="quiet" onClick={onRemove} aria-label={`Remove test ${rowNumber}`} className="min-h-0 text-sm">
          Remove
        </Button>
      </div>
    </li>
  );
}
