import { z } from 'zod';

import {
  MAX_REFERENCE_RANGE_LENGTH,
  MAX_TEST_NAME_LENGTH,
  MAX_TEST_UNIT_LENGTH,
  MAX_TEST_VALUE_LENGTH,
} from '@/constants/limits';

/** Rules for one row. Values stay text because results can be "Trace" or "< 200". */
const reviewTestSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, 'Enter the test name').max(MAX_TEST_NAME_LENGTH, 'This name is too long'),
  value: z.string().trim().min(1, 'Enter the result').max(MAX_TEST_VALUE_LENGTH, 'This result is too long'),
  unit: z.string().trim().max(MAX_TEST_UNIT_LENGTH, 'This unit is too long'),
  referenceRange: z.string().trim().max(MAX_REFERENCE_RANGE_LENGTH, 'This range is too long'),
});

/** Validation rules for the review form; the backend validates again. */
export const reviewSchema = z.object({
  tests: z.array(reviewTestSchema).min(1, 'Add at least one test'),
  confirmed: z.boolean().refine(Boolean, { error: 'Please confirm you checked the values' }),
});

export type ReviewValues = z.infer<typeof reviewSchema>;
