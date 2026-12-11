/**
 * Sensitive results: tests whose result can deeply affect a person's life and needs a doctor's
 * private conversation, not an app's explanation. Decided by plain code.
 *
 * For these tests the app:
 * - never sends them to Gemini (less health data leaves the server: DPDP data minimisation);
 * - shows a calm, fixed, code-written text instead of AI text, with no reasons, food or tips;
 * - answers chat questions about them with a fixed reply, without calling AI.
 */
import type { ReportTest } from '../../types/report.js';
import type { TestStatus } from '../../types/explanation.js';
import { TEST_STATUS } from '../../constants/index.js';

/** The kinds of sensitive tests. */
export const SENSITIVE_CATEGORY = Object.freeze({
  /** HIV, hepatitis B and C, syphilis screening. */
  INFECTION: 'infection',
  PREGNANCY: 'pregnancy',
  /** PSA, CA-125, CA 19-9, CEA, AFP and other tumour markers. */
  CANCER_MARKER: 'cancer-marker',
  GENETIC: 'genetic',
} as const);

export type SensitiveCategory = (typeof SENSITIVE_CATEGORY)[keyof typeof SENSITIVE_CATEGORY];

/**
 * What the report says, in plain terms:
 * "flagged" = positive, reactive, detected, or outside the range;
 * "clear" = negative, non-reactive, not detected, or within the range;
 * "unclear" = anything else (indeterminate, borderline, no range).
 */
export const SENSITIVE_RESULT = Object.freeze({
  FLAGGED: 'flagged',
  CLEAR: 'clear',
  UNCLEAR: 'unclear',
} as const);

export type SensitiveResult = (typeof SENSITIVE_RESULT)[keyof typeof SENSITIVE_RESULT];

/** A sensitive test found by code. */
export interface SensitiveInfo {
  category: SensitiveCategory;
  result: SensitiveResult;
}

/** Test names for each category (lower-cased names are matched). */
const CATEGORY_NAMES: readonly { category: SensitiveCategory; name: RegExp }[] = Object.freeze([
  { category: SENSITIVE_CATEGORY.INFECTION, name: /\bhiv\b|anti[- ]?hiv|\bp24\b|tri ?dot|\bhbsag\b|\bhbs ?ag\b|australia antigen|hepatitis\s*b|anti[- ]?hbc|\bhbeag\b|\bhbv\b|\bhcv\b|anti[- ]?hcv|hepatitis\s*c|\bvdrl\b|\brpr\b|\btpha\b|treponema|syphilis/ },
  { category: SENSITIVE_CATEGORY.PREGNANCY, name: /\bhcg\b|beta[- ]?hcg|β[- ]?hcg|pregnancy|\bupt\b/ },
  { category: SENSITIVE_CATEGORY.CANCER_MARKER, name: /\bpsa\b|prostate[- ]specific|\bca[- ]?125\b|\bca[- ]?19[- .]?9\b|\bca[- ]?15[- .]?3\b|\bcea\b|carcino[- ]?embryonic|alpha[- ]?feto ?protein|\bafp\b|tumou?r marker/ },
  { category: SENSITIVE_CATEGORY.GENETIC, name: /genetic|\bbrca\b|karyotyp|mutation|\bdna test\b|gene panel/ },
]);

/** Words in questions that are about sensitive topics (English and Hindi). */
export const SENSITIVE_QUESTION_PATTERN =
  /\bhiv\b|\baids\b|hepatitis|\bhbsag\b|\bhcv\b|syphilis|\bvdrl\b|\bstds?\b|\bstis?\b|sexually transmitted|pregnan|\bhcg\b|\bpsa\b|\bca[- ]?125\b|\bcea\b|tumou?r|cancer|genetic|\bbrca\b|एचआईवी|एड्स|हेपेटाइटिस|गर्भ|प्रेगनेंसी|कैंसर/i;

const NEGATIVE_TEXT = /non[- ]?reactive|\bnegative\b|not detected|\babsent\b|\bnil\b|\bnone\b/i;
const POSITIVE_TEXT = /\bpositive\b|\breactive\b|\bdetected\b|\bpresent\b/i;

/**
 * Tells what a sensitive result says, from its printed value, the code-decided status and the lab's flag.
 * @param test - The test result
 * @param status - The code-decided status
 * @returns flagged, clear or unclear
 */
function readResult(test: ReportTest, status: TestStatus): SensitiveResult {
  if (NEGATIVE_TEXT.test(test.value)) return SENSITIVE_RESULT.CLEAR;
  if (POSITIVE_TEXT.test(test.value)) return SENSITIVE_RESULT.FLAGGED;
  if (test.flag) return SENSITIVE_RESULT.FLAGGED;
  if (status === TEST_STATUS.HIGH || status === TEST_STATUS.LOW || status === TEST_STATUS.ABNORMAL) return SENSITIVE_RESULT.FLAGGED;
  if (status === TEST_STATUS.NORMAL) return SENSITIVE_RESULT.CLEAR;
  return SENSITIVE_RESULT.UNCLEAR;
}

/**
 * Tells whether a test is sensitive, and what its result says.
 * @param test - One test result
 * @param status - Its code-decided status
 * @returns The category and result, or null for an ordinary test
 */
export function getSensitiveInfo(test: ReportTest, status: TestStatus): SensitiveInfo | null {
  const name = test.name.toLowerCase();
  const match = CATEGORY_NAMES.find((entry) => entry.name.test(name));
  if (!match) return null;
  return { category: match.category, result: match.category === SENSITIVE_CATEGORY.GENETIC ? SENSITIVE_RESULT.UNCLEAR : readResult(test, status) };
}
