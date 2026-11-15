import type { REPORT_STATUS, TEST_STATUS } from '../constants/index.js';
import type { TokenUsage } from '../services/gemini/geminiClient.js';

/** Whether a result is in range. Decided by code, never by AI. */
export type TestStatus = (typeof TEST_STATUS)[keyof typeof TEST_STATUS];

/** Everyday foods that may help support a healthy level. */
export interface FoodSuggestions {
  vegetarian: string[];
  nonVegetarian: string[];
  /** Foods to cut down on. */
  limit: string[];
}

/** What Gemini writes about one test. Mirrors EXPLANATION_SCHEMA. */
export interface GeminiTestExplanation {
  id: string;
  whatItMeasures: string;
  whatThisMeans: string;
  commonReasons: string[];
  foodSuggestions: FoodSuggestions;
  lifestyleTips: string[];
}

/** Gemini's whole answer. Mirrors EXPLANATION_SCHEMA. */
export interface GeminiExplanation {
  summary: string;
  tests: GeminiTestExplanation[];
  questionsForDoctor: string[];
}

/** One test as shown on the explanation page: the result, its status, and the explanation. */
export interface ExplainedTest extends Omit<GeminiTestExplanation, 'id'> {
  name: string;
  value: string;
  unit: string | null;
  range: string | null;
  status: TestStatus;
}

/** Contents of the `<id>.explanation.json` file. */
export interface Explanation {
  reportId: string;
  explainedAt: string;
  model: string | null;
  usage: TokenUsage | null;
  summary: string;
  tests: ExplainedTest[];
  questionsForDoctor: string[];
  disclaimer: string;
}

/** What GET /reports/:id/explanation returns. */
export type ExplanationResult =
  | { id: string; status: typeof REPORT_STATUS.PROCESSING | typeof REPORT_STATUS.FAILED }
  | { id: string; status: typeof REPORT_STATUS.DONE; explanation: Explanation };
