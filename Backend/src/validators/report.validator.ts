import { z } from 'zod';

import { MAX_TESTS_PER_REPORT } from '../constants/index.js';

const MAX_TEST_NAME_LENGTH = 120;
const MAX_VALUE_LENGTH = 60;
const MAX_UNIT_LENGTH = 40;
const MAX_RANGE_LENGTH = 120;

/** Route params carrying a report id. */
export const reportIdParams = z.object({
  id: z.uuid('Report not found'),
});

/** One reviewed test row. `id` is present for rows that came from the report. */
const testInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Enter the test name').max(MAX_TEST_NAME_LENGTH),
  value: z.string().trim().min(1, 'Enter the result').max(MAX_VALUE_LENGTH),
  unit: z.string().trim().max(MAX_UNIT_LENGTH).default(''),
  referenceRange: z.string().trim().max(MAX_RANGE_LENGTH).default(''),
});

/** Body for PUT /reports/:id/tests: the full corrected list, in display order. */
export const replaceTestsBody = z.object({
  tests: z
    .array(testInput)
    .max(MAX_TESTS_PER_REPORT)
    .refine((tests) => {
      const ids = tests.map((test) => test.id).filter(Boolean);
      return new Set(ids).size === ids.length;
    }, 'Each test can appear only once'),
});

export type ReportIdParams = z.infer<typeof reportIdParams>;
export type ReplaceTestsBody = z.infer<typeof replaceTestsBody>;
