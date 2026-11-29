import { ERROR_CODES, EXPLANATION_DISCLAIMER, HTTP_STATUS, NO_DIAGNOSIS_TEXT, NO_TESTS_SUMMARY, REPORT_STATUS, TEST_STATUS } from '../constants/index.js';
import type { Explanation, ExplainedTest, ExplanationResult, GeminiExplanation } from '../types/explanation.js';
import type { ExtractedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { EXPLANATION_PROMPT, EXPLANATION_SCHEMA } from './gemini/explanationPrompt.js';
import { GeminiError, generateJsonFromText } from './gemini/geminiClient.js';
import type { FoundPassage } from './rag/knowledgeStore.js';
import { toSources } from './rag/sources.js';
import { findSourcesForTests } from './rag/sourceMatcher.js';
import { getExtractedReportOrThrow } from './report.service.js';
import { removeDiagnosisClaims, removeDiagnosisItems } from './rules/diagnosisGuard.js';
import { getTestStatus, needsAttention } from './rules/testStatus.js';
import { readReportDocument, REPORT_DOCUMENT, writeReportDocument } from './storage.service.js';

/** Reports whose explanation is being written right now. In memory for now, like extraction. */
const explainingIds = new Set<string>();
/** Reports whose last explanation attempt failed. */
const failedExplanationIds = new Set<string>();

const EMPTY_ADVICE = { commonReasons: [], foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] }, lifestyleTips: [] };

/** Counts written to the log for each explanation (never test values or names). */
interface ExplanationStats {
  testsWithSources: number;
  testsWithoutSources: number;
  /** Tests where Gemini cited none of the given passages (all given passages are then shown). */
  uncitedTests: number;
  /** Sentences or items removed because they said the patient has, or does not have, a condition. */
  diagnosisClaimsRemoved: number;
}

/** The words Gemini writes for one test. */
type TestWords = Pick<ExplainedTest, 'whatItMeasures' | 'whatThisMeans' | 'commonReasons' | 'foodSuggestions' | 'lifestyleTips'>;

/**
 * Applies the no-diagnosis rule to one test's AI text: removes any sentence or item that says the
 * patient has, or does not have, a disease or condition. If nothing is left of "what this means",
 * a fixed sentence based on the code-decided status is used instead.
 * @param words - What Gemini wrote for the test
 * @param status - The code-decided status
 * @param stats - Counts for the log (diagnosisClaimsRemoved is increased)
 * @returns The cleaned words
 */
function applyNoDiagnosisRule(words: TestWords, status: ExplainedTest['status'], stats: ExplanationStats): TestWords {
  const measures = removeDiagnosisClaims(words.whatItMeasures);
  const means = removeDiagnosisClaims(words.whatThisMeans);
  const reasons = removeDiagnosisItems(words.commonReasons);
  const tips = removeDiagnosisItems(words.lifestyleTips);
  stats.diagnosisClaimsRemoved += measures.removed + means.removed + reasons.removed + tips.removed;

  let whatThisMeans = means.text;
  if (!whatThisMeans && words.whatThisMeans) {
    if (status === TEST_STATUS.NORMAL) whatThisMeans = NO_DIAGNOSIS_TEXT.NORMAL;
    else if (status === TEST_STATUS.UNKNOWN) whatThisMeans = NO_DIAGNOSIS_TEXT.UNKNOWN;
    else whatThisMeans = NO_DIAGNOSIS_TEXT.OUT_OF_RANGE;
  }
  return { ...words, whatItMeasures: measures.text, whatThisMeans, commonReasons: reasons.items, lifestyleTips: tips.items };
}

/**
 * Builds the plain-language explanation of a report (RAG): each test is matched to its trusted
 * MedlinePlus page, and Gemini writes only from those passages. Code decides each test's status,
 * checks the citations, and blanks the explanation of any test without a trusted source.
 * Only age, sex, and test results are sent, never the patient's name or id.
 * @param report - The (possibly user-edited) extracted report
 * @returns The explanation to store, and counts for the log
 * @throws {GeminiError} When Gemini fails or returns an unusable answer
 * @throws {OllamaError | Error} When the knowledge library or embedding model cannot be reached
 */
async function buildExplanation(report: ExtractedReport): Promise<{ explanation: Explanation; stats: ExplanationStats }> {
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
  const stats: ExplanationStats = { testsWithSources: 0, testsWithoutSources: 0, uncitedTests: 0, diagnosisClaimsRemoved: 0 };

  if (tests.length === 0) {
    return { explanation: { ...base, model: null, usage: null, summary: NO_TESTS_SUMMARY, tests: [], questionsForDoctor: [] }, stats };
  }

  // Number every passage (s1, s2, ...) so Gemini can say which ones it used.
  const matches = await findSourcesForTests(tests);
  const passageById = new Map<string, FoundPassage>();
  const givenIds = matches.map((match) =>
    match.passages.map((passage) => {
      const id = `s${passageById.size + 1}`;
      passageById.set(id, passage);
      return id;
    }),
  );

  const input = {
    patient: { age: report.data.patient.age, sex: report.data.patient.sex },
    tests: tests.map((test, index) => ({
      ...test,
      sources: givenIds[index]!.map((id) => {
        const passage = passageById.get(id)!;
        return { id, from: `${passage.title} - ${passage.section}`, text: passage.text };
      }),
    })),
  };
  const result = await generateJsonFromText<GeminiExplanation>({
    prompt: EXPLANATION_PROMPT,
    input: JSON.stringify(input),
    schema: EXPLANATION_SCHEMA,
  });
  const written = new Map(result.data.tests.map((test) => [test.id, test]));

  const explained: ExplainedTest[] = tests.map(({ id, section: _section, ...test }, index) => {
    const given = givenIds[index]!;
    if (given.length === 0) {
      // No trusted page for this test: no AI text at all; the page shows "ask your doctor".
      stats.testsWithoutSources += 1;
      return { ...test, whatItMeasures: '', whatThisMeans: '', ...EMPTY_ADVICE, hasTrustedSource: false, sourceTestId: null, sources: [] };
    }

    stats.testsWithSources += 1;
    const { id: _id, usedSources = [], ...words } = written.get(id) ?? { id, usedSources: [], whatItMeasures: '', whatThisMeans: '', ...EMPTY_ADVICE };
    // Only ids we actually gave for this test count; if Gemini cited none, show all given passages.
    let cited = usedSources.filter((sourceId) => given.includes(sourceId));
    if (cited.length === 0) {
      stats.uncitedTests += 1;
      cited = given;
    }
    return {
      ...test,
      ...applyNoDiagnosisRule(words, test.status, stats),
      // Advice is only kept for results that need attention, whatever Gemini returned.
      ...(needsAttention(test.status) ? {} : EMPTY_ADVICE),
      hasTrustedSource: true,
      sourceTestId: matches[index]!.testId,
      sources: toSources(cited.map((sourceId) => passageById.get(sourceId)!)),
    };
  });

  const guardedSummary = removeDiagnosisClaims(result.data.summary);
  const guardedQuestions = removeDiagnosisItems(result.data.questionsForDoctor);
  stats.diagnosisClaimsRemoved += guardedSummary.removed + guardedQuestions.removed;

  return {
    explanation: {
      ...base,
      model: result.model,
      usage: result.usage,
      summary: guardedSummary.text || NO_DIAGNOSIS_TEXT.SUMMARY,
      tests: explained,
      questionsForDoctor: guardedQuestions.items,
    },
    stats,
  };
}

/**
 * Writes the explanation in the background and logs the outcome. Never throws.
 * @param report - The report to explain
 */
async function explainInBackground(report: ExtractedReport): Promise<void> {
  try {
    const { explanation, stats } = await buildExplanation(report);
    const filePath = await writeReportDocument(report.id, REPORT_DOCUMENT.EXPLANATION, explanation);
    console.log(
      JSON.stringify({ level: 'info', message: 'Explanation saved', reportId: report.id, filePath, ...stats, ...explanation.usage }),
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
