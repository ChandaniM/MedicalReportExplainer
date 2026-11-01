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
    <li className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-[2fr_1fr_1fr_1.5fr_auto] sm:items-start">
      <TextField
        id={`tests.${index}.name`}
        label="Test"
        error={rowErrors?.name?.message}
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
        {...register(`tests.${index}.referenceRange`)}
      />
      <Button variant="secondary" onClick={onRemove} aria-label={`Remove test ${rowNumber}`} className="sm:mt-6">
        Remove
      </Button>
    </li>
  );
}
