import type { DIET, REPORT_STATUS, SENSITIVE_RESULT, TEST_STATUS } from '../constants/api';

/** Whether a result is in range. Mirrors the backend TestStatus. */
export type TestStatus = (typeof TEST_STATUS)[keyof typeof TEST_STATUS];

/** What a sensitive result says. Mirrors the backend SensitiveResult. */
export type SensitiveResult = (typeof SENSITIVE_RESULT)[keyof typeof SENSITIVE_RESULT];

/** Which food list to show. */
export type Diet = (typeof DIET)[keyof typeof DIET];

/** A trusted passage an explanation or answer is based on. Mirrors the backend ExplanationSource. */
export interface ExplanationSource {
  title: string;
  section: string;
  url: string;
  attribution: string;
}

/** One explained test. Mirrors the backend ExplainedTest. */
export interface ExplainedTest {
  name: string;
  value: string;
  unit: string | null;
  range: string | null;
  status: TestStatus;
  /** Far outside the range (critical value, decided by the backend's code): contact a doctor today. Missing in older explanations. */
  urgent?: boolean;
  /**
   * Set for HIV, hepatitis, syphilis, pregnancy, cancer-marker and genetic tests: the text is fixed
   * and code-written by the backend. Missing in older explanations.
   */
  sensitive?: { category: string; result: SensitiveResult } | null;
  whatItMeasures: string;
  whatThisMeans: string;
  commonReasons: string[];
  foodSuggestions: { vegetarian: string[]; nonVegetarian: string[]; limit: string[] };
  lifestyleTips: string[];
  /** False when no trusted page matched: no explanation, show "ask your doctor". */
  hasTrustedSource: boolean;
  sources: ExplanationSource[];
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
