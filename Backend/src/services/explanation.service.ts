import { ERROR_CODES, EXPLANATION_DISCLAIMER, HTTP_STATUS, NO_DIAGNOSIS_TEXT, NO_TESTS_SUMMARY, REPORT_STATUS, SENSITIVE_TEXT, SENTENCE_SPLIT, TEST_STATUS, URGENT_TEXT } from '../constants/index.js';
import type { Explanation, ExplainedTest, ExplanationResult, GeminiExplanation } from '../types/explanation.js';
import type { ExtractedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { EXPLANATION_PROMPT, EXPLANATION_SCHEMA } from './gemini/explanationPrompt.js';
import { GeminiError, generateJsonFromText } from './gemini/geminiClient.js';
import type { FoundPassage } from './rag/knowledgeStore.js';
import { toSources } from './rag/sources.js';
import { findSourcesForTests } from './rag/sourceMatcher.js';
import { getExtractedReportOrThrow } from './report.service.js';
import { addCounts, cleanItems, cleanText, type SafetyCounts } from './rules/safetyRules.js';
import { getCriticalResult } from './rules/criticalValues.js';
import { getSensitiveInfo, SENSITIVE_RESULT, type SensitiveInfo } from './rules/sensitiveTests.js';
import { collectPersonalValues, purifyForAi } from './rules/privacyFilter.js';
import { getTestStatus, needsAttention } from './rules/testStatus.js';
import { startBackgroundJob } from './jobs/backgroundJobs.js';
import { JOB_KIND, markJobFinished, markJobProcessing, readJobStatus } from './jobs/jobStatus.js';
import { readReportDocument, REPORT_DOCUMENT, writeReportDocument } from './storage.service.js';

const EMPTY_ADVICE = { commonReasons: [], foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] }, lifestyleTips: [] };
/** Advice for a critical result: no food or habit tips, only the fixed "contact a doctor today" line. */
const URGENT_ADVICE = { foodSuggestions: EMPTY_ADVICE.foodSuggestions, lifestyleTips: [URGENT_TEXT.TIP] };

/** Counts written to the log for each explanation (never test values or names). */
interface ExplanationStats {
  testsWithSources: number;
  testsWithoutSources: number;
  /** Tests where Gemini cited none of the given passages (all given passages are then shown). */
  uncitedTests: number;
  /** Sentences or items removed by the safety rules (no diagnosis, no medicines). */
  removedBySafetyRules: SafetyCounts;
}

/** The words Gemini writes for one test. */
type TestWords = Pick<ExplainedTest, 'whatItMeasures' | 'whatThisMeans' | 'commonReasons' | 'foodSuggestions' | 'lifestyleTips'>;

/**
 * Puts a fixed, code-written notice in front of the summary when any result is critical, so the
 * AI can never play it down.
 * @param summary - The (already checked) summary
 * @param tests - The tests with their code-decided urgent flag
 * @returns The summary, with the notice first when needed
 */
function withUrgentNotice(summary: string, tests: { name: string; urgent: boolean }[]): string {
  const urgent = tests.filter((test) => test.urgent).map((test) => test.name);
  return urgent.length > 0 ? `${URGENT_TEXT.summary(urgent)} ${summary}` : summary;
}

/**
 * Adds a fixed line to the summary when a sensitive result (HIV, pregnancy, cancer marker, ...) is flagged.
 * @param summary - The summary so far
 * @param sensitive - Sensitive info per test (null for ordinary tests)
 * @returns The summary, with the line added when needed
 */
function withSensitiveNotice(summary: string, sensitive: (SensitiveInfo | null)[]): string {
  if (!sensitive.some((info) => info !== null)) return summary;
  // Gemini did not see the sensitive results, so it must not say that everything is normal.
  const kept = summary
    .split(SENTENCE_SPLIT)
    .filter((sentence) => !ALL_NORMAL_CLAIM.test(sentence))
    .join(' ')
    .trim();
  const text = kept || NO_DIAGNOSIS_TEXT.SUMMARY;
  return sensitive.some((info) => info?.result === SENSITIVE_RESULT.FLAGGED) ? `${text} ${SENSITIVE_TEXT.SUMMARY}` : text;
}

/** "All your results are normal", "no abnormal results", "everything looks fine" and similar. */
const ALL_NORMAL_CLAIM =
  /\b(?:no|none of the|not any)\s+(?:other\s+)?(?:abnormal|out[- ]of[- ]range|concerning|worrying)\b|\ball\s+(?:of\s+)?(?:your\s+|the\s+|other\s+)?(?:results?|tests?|values?|levels?)\s+(?:are|were|look|came back)\s+(?:normal|fine|good|within)|\beverything\s+(?:is|looks|was)\s+(?:normal|fine|good)\b|\b(?:all|every)\s+(?:result|test)s?\s+(?:is|are)\s+within\b/i;

/**
 * Applies the safety rules to one test's AI text: removes any sentence or item that says the
 * patient has, or does not have, a condition, or that names, doses or recommends a medicine,
 * supplement or remedy. If nothing is left of "what this means", a fixed sentence based on the
 * code-decided status is used instead.
 * @param words - What Gemini wrote for the test
 * @param status - The code-decided status
 * @param stats - Counts for the log (removedBySafetyRules is increased)
 * @returns The cleaned words
 */
function applySafetyRules(words: TestWords, status: ExplainedTest['status'], stats: ExplanationStats): TestWords {
  const measures = cleanText(words.whatItMeasures);
  const means = cleanText(words.whatThisMeans);
  const reasons = cleanItems(words.commonReasons);
  const tips = cleanItems(words.lifestyleTips);
  const vegetarian = cleanItems(words.foodSuggestions.vegetarian);
  const nonVegetarian = cleanItems(words.foodSuggestions.nonVegetarian);
  const limit = cleanItems(words.foodSuggestions.limit);
  addCounts(stats.removedBySafetyRules, measures.counts, means.counts, reasons.counts, tips.counts, vegetarian.counts, nonVegetarian.counts, limit.counts);

  let whatThisMeans = means.text;
  if (!whatThisMeans && words.whatThisMeans) {
    if (status === TEST_STATUS.NORMAL) whatThisMeans = NO_DIAGNOSIS_TEXT.NORMAL;
    else if (status === TEST_STATUS.UNKNOWN) whatThisMeans = NO_DIAGNOSIS_TEXT.UNKNOWN;
    else whatThisMeans = NO_DIAGNOSIS_TEXT.OUT_OF_RANGE;
  }
  return {
    whatItMeasures: measures.text,
    whatThisMeans,
    commonReasons: reasons.items,
    foodSuggestions: { vegetarian: vegetarian.items, nonVegetarian: nonVegetarian.items, limit: limit.items },
    lifestyleTips: tips.items,
  };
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
    // Far outside the range: the patient should contact a doctor today. Decided by code.
    urgent: getCriticalResult(test) !== null,
  }));
  // HIV, hepatitis, syphilis, pregnancy, cancer markers, genetic tests: fixed texts, never sent to Gemini.
  const sensitive = report.data.tests.map((test, index) => getSensitiveInfo(test, tests[index]!.status));
  const base = { reportId: report.id, explainedAt: new Date().toISOString(), disclaimer: EXPLANATION_DISCLAIMER };
  const stats: ExplanationStats = { testsWithSources: 0, testsWithoutSources: 0, uncitedTests: 0, removedBySafetyRules: { diagnosis: 0, medicine: 0 } };

  if (tests.length === 0) {
    return { explanation: { ...base, model: null, usage: null, summary: NO_TESTS_SUMMARY, tests: [], questionsForDoctor: [] }, stats };
  }

  // Number every passage (s1, s2, ...) so Gemini can say which ones it used.
  // Sensitive tests are never searched: the search text (name and status) would go to the embedding API.
  const ordinaryIndexes = tests.flatMap((_test, index) => (sensitive[index] === null ? [index] : []));
  const ordinaryMatches = await findSourcesForTests(ordinaryIndexes.map((index) => tests[index]!));
  const matches = tests.map(() => ({ testId: null as string | null, passages: [] as FoundPassage[] }));
  ordinaryIndexes.forEach((testIndex, i) => {
    matches[testIndex] = ordinaryMatches[i]!;
  });
  const passageById = new Map<string, FoundPassage>();
  const givenIds = matches.map((match) =>
    match.passages.map((passage) => {
      const id = `s${passageById.size + 1}`;
      passageById.set(id, passage);
      return id;
    }),
  );

  // The privacy filter removes the patient's name, id, phone and other personal details, even inside text.
  const input = purifyForAi({
    patient: { age: report.data.patient.age, sex: report.data.patient.sex },
    tests: tests
      .map((test, index) => ({
        ...test,
        sources: givenIds[index]!.map((id) => {
          const passage = passageById.get(id)!;
          return { id, from: `${passage.title} - ${passage.section}`, text: passage.text };
        }),
      }))
      .filter((_test, index) => sensitive[index] === null),
    // Tells Gemini some results were left out on purpose, so it never says "all results are normal".
    someResultsNotIncluded: sensitive.some((info) => info !== null),
  }, collectPersonalValues(report.data));
  // When every test is sensitive, nothing is sent to Gemini.
  const result =
    input.tests.length > 0
      ? await generateJsonFromText<GeminiExplanation>({ prompt: EXPLANATION_PROMPT, input: JSON.stringify(input), schema: EXPLANATION_SCHEMA })
      : { data: { summary: '', tests: [], questionsForDoctor: [] } satisfies GeminiExplanation, model: null, usage: null };
  const written = new Map(result.data.tests.map((test) => [test.id, test]));

  const explained: ExplainedTest[] = tests.map(({ id, section: _section, ...test }, index) => {
    const given = givenIds[index]!;
    const sensitiveInfo = sensitive[index]!;
    if (sensitiveInfo) {
      // Fixed, code-written text only. Never searched (see above), so it has no linked sources.
      return {
        ...test,
        ...EMPTY_ADVICE,
        whatItMeasures: '',
        whatThisMeans: SENSITIVE_TEXT[sensitiveInfo.category][sensitiveInfo.result],
        sensitive: sensitiveInfo,
        hasTrustedSource: given.length > 0,
        sourceTestId: given.length > 0 ? matches[index]!.testId : null,
        sources: toSources(given.map((sourceId) => passageById.get(sourceId)!)),
      };
    }
    if (given.length === 0) {
      // No trusted page for this test: no AI text at all; the page shows "ask your doctor".
      stats.testsWithoutSources += 1;
      return { ...test, whatItMeasures: '', whatThisMeans: '', ...EMPTY_ADVICE, ...(test.urgent ? URGENT_ADVICE : {}), sensitive: null, hasTrustedSource: false, sourceTestId: null, sources: [] };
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
      ...applySafetyRules(words, test.status, stats),
      // Advice is only kept for results that need attention, whatever Gemini returned.
      ...(needsAttention(test.status) ? {} : EMPTY_ADVICE),
      // An urgent result gets no food or habit tips, only "contact a doctor today".
      ...(test.urgent ? URGENT_ADVICE : {}),
      sensitive: null,
      hasTrustedSource: true,
      sourceTestId: matches[index]!.testId,
      sources: toSources(cited.map((sourceId) => passageById.get(sourceId)!)),
    };
  });

  const guardedSummary = cleanText(result.data.summary);
  const guardedQuestions = cleanItems(result.data.questionsForDoctor);
  addCounts(stats.removedBySafetyRules, guardedSummary.counts, guardedQuestions.counts);

  return {
    explanation: {
      ...base,
      model: result.model,
      usage: result.usage,
      summary: withSensitiveNotice(withUrgentNotice(guardedSummary.text || NO_DIAGNOSIS_TEXT.SUMMARY, tests), sensitive),
      tests: explained,
      questionsForDoctor: guardedQuestions.items,
    },
    stats,
  };
}

/**
 * Writes the explanation and logs the outcome. Never throws: its status is stored instead.
 * Runs after the API has answered (in this process locally, as a separate Lambda run when deployed).
 * @param report - The report to explain
 */
export async function explainInBackground(report: ExtractedReport): Promise<void> {
  try {
    const { explanation, stats } = await buildExplanation(report);
    const filePath = await writeReportDocument(report.id, REPORT_DOCUMENT.EXPLANATION, explanation);
    await markJobFinished(report.id, JOB_KIND.EXPLANATION, REPORT_STATUS.DONE);
    console.log(
      JSON.stringify({ level: 'info', message: 'Explanation saved', reportId: report.id, filePath, ...stats, ...explanation.usage }),
    );
  } catch (err) {
    await markJobFinished(report.id, JOB_KIND.EXPLANATION, REPORT_STATUS.FAILED).catch(() => undefined);
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Explanation failed',
        reportId: report.id,
        geminiStatus: err instanceof GeminiError ? err.status : undefined,
        cause: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

/**
 * Background-job entry point: explains a report from its latest saved data.
 * @param id - Report id
 */
export async function explainReportById(id: string): Promise<void> {
  const report = await getExtractedReportOrThrow(id);
  await explainInBackground(report);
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
  if ((await readJobStatus(id, JOB_KIND.EXPLANATION)) !== REPORT_STATUS.PROCESSING) {
    await markJobProcessing(id, JOB_KIND.EXPLANATION);
    try {
      await startBackgroundJob({ type: 'explain', reportId: id }, () => explainInBackground(report));
    } catch (err) {
      await markJobFinished(id, JOB_KIND.EXPLANATION, REPORT_STATUS.FAILED);
      console.error(JSON.stringify({ level: 'error', message: 'Could not start explanation', reportId: id, cause: err instanceof Error ? err.message : String(err) }));
    }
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
  const status = await readJobStatus(id, JOB_KIND.EXPLANATION);
  if (status === REPORT_STATUS.PROCESSING) return { id, status: REPORT_STATUS.PROCESSING };
  if (status === REPORT_STATUS.FAILED) return { id, status: REPORT_STATUS.FAILED };
  const explanation = await readReportDocument<Explanation>(id, REPORT_DOCUMENT.EXPLANATION);
  if (explanation) return { id, status: REPORT_STATUS.DONE, explanation };
  throw new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'No explanation found for this report');
}
