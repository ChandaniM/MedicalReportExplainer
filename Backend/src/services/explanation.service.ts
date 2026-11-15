import { ERROR_CODES, EXPLANATION_DISCLAIMER, HTTP_STATUS, NO_TESTS_SUMMARY, REPORT_STATUS } from '../constants/index.js';
import type { Explanation, ExplainedTest, ExplanationResult, GeminiExplanation } from '../types/explanation.js';
import type { ExtractedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { EXPLANATION_PROMPT, EXPLANATION_SCHEMA } from './gemini/explanationPrompt.js';
import { GeminiError, generateJsonFromText } from './gemini/geminiClient.js';
import { getExtractedReportOrThrow } from './report.service.js';
import { getTestStatus, needsAttention } from './rules/testStatus.js';
import { readReportDocument, REPORT_DOCUMENT, writeReportDocument } from './storage.service.js';

/** Reports whose explanation is being written right now. In memory for now, like extraction. */
const explainingIds = new Set<string>();
/** Reports whose last explanation attempt failed. */
const failedExplanationIds = new Set<string>();

const EMPTY_ADVICE = { commonReasons: [], foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] }, lifestyleTips: [] };

/**
 * Builds the plain-language explanation of a report. Code decides each test's status;
 * Gemini only writes the words. Only age, sex, and test results are sent, never the
 * patient's name or id.
 * @param report - The (possibly user-edited) extracted report
 * @returns The explanation to store
 * @throws {GeminiError} When Gemini fails or returns an unusable answer
 */
async function buildExplanation(report: ExtractedReport): Promise<Explanation> {
  const tests = report.data.tests.map((test, index) => ({
    id: `t${index + 1}`,
    section: test.section,
    name: test.name,
    value: test.value,
    unit: test.unit,
    range: test.range,
    status: getTestStatus(test),
  }));
  const base = { reportId: report.id, explainedAt: new Date().toISOString(), disclaimer: EXPLANATION_DISCLAIMER };

  if (tests.length === 0) {
    return { ...base, model: null, usage: null, summary: NO_TESTS_SUMMARY, tests: [], questionsForDoctor: [] };
  }

  const input = { patient: { age: report.data.patient.age, sex: report.data.patient.sex }, tests };
  const result = await generateJsonFromText<GeminiExplanation>({
    prompt: EXPLANATION_PROMPT,
    input: JSON.stringify(input),
    schema: EXPLANATION_SCHEMA,
  });
  const written = new Map(result.data.tests.map((test) => [test.id, test]));

  const explained: ExplainedTest[] = tests.map(({ id, section: _section, ...test }) => {
    const { id: _id, ...words } = written.get(id) ?? { id, whatItMeasures: '', whatThisMeans: '', ...EMPTY_ADVICE };
    // Advice is only kept for results that need attention, whatever Gemini returned.
    return { ...test, ...words, ...(needsAttention(test.status) ? {} : EMPTY_ADVICE) };
  });

  return {
    ...base,
    model: result.model,
    usage: result.usage,
    summary: result.data.summary,
    tests: explained,
    questionsForDoctor: result.data.questionsForDoctor,
  };
}

/**
 * Writes the explanation in the background and logs the outcome. Never throws.
 * @param report - The report to explain
 */
async function explainInBackground(report: ExtractedReport): Promise<void> {
  try {
    const explanation = await buildExplanation(report);
    const filePath = await writeReportDocument(report.id, REPORT_DOCUMENT.EXPLANATION, explanation);
    console.log(
      JSON.stringify({ level: 'info', message: 'Explanation saved', reportId: report.id, filePath, ...explanation.usage }),
    );
  } catch (err) {
    failedExplanationIds.add(report.id);
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Explanation failed',
        reportId: report.id,
        geminiStatus: err instanceof GeminiError ? err.status : undefined,
        cause: err instanceof Error ? err.message : String(err),
      }),
    );
  } finally {
    explainingIds.delete(report.id);
  }
}

/**
 * Starts explaining a report in the background, from its latest saved data.
 * Asking again while it is already running does not start a second run.
 * @param id - Report id (already validated as a UUID)
 * @returns Status "processing"
 * @throws {AppError} 404 if the report does not exist, 409 if it has not been read yet
 */
export async function startExplanation(id: string): Promise<ExplanationResult> {
  const report = await getExtractedReportOrThrow(id);
  if (!explainingIds.has(id)) {
    explainingIds.add(id);
    failedExplanationIds.delete(id);
    void explainInBackground(report);
  }
  return { id, status: REPORT_STATUS.PROCESSING };
}

/**
 * Returns a report's explanation once written, otherwise its status.
 * @param id - Report id (already validated as a UUID)
 * @returns `processing`, `failed`, or `done` with the explanation
 * @throws {AppError} 404 if no explanation was asked for
 */
export async function getExplanationResult(id: string): Promise<ExplanationResult> {
  if (explainingIds.has(id)) return { id, status: REPORT_STATUS.PROCESSING };
  if (failedExplanationIds.has(id)) return { id, status: REPORT_STATUS.FAILED };
  const explanation = await readReportDocument<Explanation>(id, REPORT_DOCUMENT.EXPLANATION);
  if (explanation) return { id, status: REPORT_STATUS.DONE, explanation };
  throw new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'No explanation found for this report');
}
