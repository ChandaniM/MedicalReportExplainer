import type { DIET, REPORT_STATUS, TEST_STATUS } from '../constants/api';

/** Whether a result is in range. Mirrors the backend TestStatus. */
export type TestStatus = (typeof TEST_STATUS)[keyof typeof TEST_STATUS];

/** Which food list to show. */
export type Diet = (typeof DIET)[keyof typeof DIET];

/** One explained test. Mirrors the backend ExplainedTest. */
export interface ExplainedTest {
  name: string;
  value: string;
  unit: string | null;
  range: string | null;
  status: TestStatus;
  whatItMeasures: string;
  whatThisMeans: string;
  commonReasons: string[];
  foodSuggestions: { vegetarian: string[]; nonVegetarian: string[]; limit: string[] };
  lifestyleTips: string[];
}

/** The explanation of a report. Mirrors the backend Explanation. */
export interface Explanation {
  reportId: string;
  explainedAt: string;
  summary: string;
  tests: ExplainedTest[];
  questionsForDoctor: string[];
  disclaimer: string;
}

/** Response of GET /reports/:id/explanation. */
export type ExplanationResult =
  | { id: string; status: typeof REPORT_STATUS.PROCESSING | typeof REPORT_STATUS.FAILED }
  | { id: string; status: typeof REPORT_STATUS.DONE; explanation: Explanation };
