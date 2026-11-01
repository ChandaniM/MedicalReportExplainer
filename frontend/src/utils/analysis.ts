import { ATTENTION_STATUSES } from '@/constants/status';
import type { AnalysisResult, AnalyzedTest, Citation, Explanation, TestStatus } from '@/types/report';

/**
 * Lists every test in an analysis, across panels.
 * @param analysis - The analysis
 * @returns All analyzed tests
 */
export function getAllTests(analysis: AnalysisResult): AnalyzedTest[] {
  return analysis.panels.flatMap((panel) => panel.tests);
}

/**
 * Filters tests by the statuses the backend assigned.
 * @param tests - The tests to filter
 * @param statuses - The statuses to keep
 * @returns The matching tests
 */
export function filterByStatus(tests: AnalyzedTest[], statuses: readonly TestStatus[]): AnalyzedTest[] {
  return tests.filter((test) => statuses.includes(test.status));
}

/**
 * Builds the overall summary line.
 * @param tests - All analyzed tests
 * @returns A sentence such as "3 values need attention: LDL, MCV, Hemoglobin."
 */
export function buildSummary(tests: AnalyzedTest[]): string {
  const flagged = filterByStatus(tests, ATTENTION_STATUSES);
  if (flagged.length === 0) return 'No values were flagged as outside their range.';
  const noun = flagged.length === 1 ? '1 value needs' : `${flagged.length} values need`;
  return `${noun} attention: ${flagged.map((test) => test.name).join(', ')}.`;
}

/**
 * Keeps only citations with a web link, so backend data can never produce a script URL.
 * @param citations - Citations from the API
 * @returns The citations that are safe to link
 */
export function getSafeCitations(citations: Citation[]): Citation[] {
  return citations.filter((citation) => /^https?:\/\//i.test(citation.url));
}

/**
 * Decides whether an explanation may be shown. An answer with no source is never shown.
 * @param explanation - The explanation
 * @returns True when it is backed by at least one citation
 */
export function isGrounded(explanation: Explanation): boolean {
  return !explanation.insufficientContext && getSafeCitations(explanation.citations).length > 0;
}
