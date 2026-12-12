import {
  AI_UNAVAILABLE_MESSAGE,
  CHAT_LIMITS,
  CHAT_ROLE,
  EMERGENCY_PATTERN,
  NO_DIAGNOSIS_TEXT,
  NO_MEDICINE_REPLY,
  SELF_HARM_PATTERN,
  SELF_HARM_REPLY,
  SENSITIVE_TEXT,
  EMERGENCY_REPLY,
  ERROR_CODES,
  HTTP_STATUS,
} from '../constants/index.js';
import type { Chat, ChatMessage, GeminiAnswer } from '../types/chat.js';
import type { Explanation, ExplanationSource } from '../types/explanation.js';
import type { ExtractedReport } from '../types/report.js';
import { AppError } from '../utils/AppError.js';
import { GeminiError, generateJsonFromText } from './gemini/geminiClient.js';
import { QUESTION_PROMPT, QUESTION_SCHEMA } from './gemini/questionPrompt.js';
import type { FoundPassage } from './rag/knowledgeStore.js';
import { toSources } from './rag/sources.js';
import { findSourcesForQuestion } from './rag/sourceMatcher.js';
import { getExtractedReportOrThrow } from './report.service.js';
import { cleanText } from './rules/safetyRules.js';
import { getCriticalResult } from './rules/criticalValues.js';
import { getSensitiveInfo, SENSITIVE_QUESTION_PATTERN } from './rules/sensitiveTests.js';
import { collectPersonalValues, purifyForAi, scrubText } from './rules/privacyFilter.js';
import { getTestStatus, needsAttention } from './rules/testStatus.js';
import { readReportDocument, REPORT_DOCUMENT, writeReportDocument } from './storage.service.js';

/** Reports with a question being answered right now, so two answers never overwrite each other. */
const answeringIds = new Set<string>();

/**
 * Reads the chat about a report.
 * @param id - Report id (already validated as a UUID)
 * @returns The messages so far (empty when no question was asked yet)
 * @throws {AppError} 404 if the report does not exist, 409 if it has not been read yet
 */
export async function getChat(id: string): Promise<ChatMessage[]> {
  await getExtractedReportOrThrow(id);
  const chat = await readReportDocument<Chat>(id, REPORT_DOCUMENT.CHAT);
  return chat?.messages ?? [];
}

/**
 * Builds what Gemini gets with a question: only age, sex, the test results with their
 * code-decided status, and the explanation already shown. Never the name or patient id.
 * @param report - The saved report
 * @param explanation - The explanation, if one was written
 * @returns The report context
 */
function buildContext(report: ExtractedReport, explanation: Explanation | null) {
  // Decided again from the report, because explanations saved before the sensitive rule have no
  // "sensitive" field and must not leak those results either.
  const sensitiveNames = new Set(
    report.data.tests.filter((test) => getSensitiveInfo(test, getTestStatus(test)) !== null).map((test) => test.name),
  );
  // An old explanation's summary was written while Gemini could still see sensitive results.
  const isOldExplanation = explanation !== null && explanation.tests.some((test) => test.sensitive === undefined);
  const hideSummary = isOldExplanation && sensitiveNames.size > 0;
  return {
    report: {
      age: report.data.patient.age,
      sex: report.data.patient.sex,
      // Sensitive results (HIV, pregnancy, cancer markers, ...) are never sent to Gemini.
      tests: report.data.tests
        .filter((test) => !sensitiveNames.has(test.name))
        .map((test) => ({
          name: test.name,
          value: test.value,
          unit: test.unit,
          range: test.range,
          status: getTestStatus(test),
          urgent: getCriticalResult(test) !== null,
        })),
    },
    explanation: explanation && {
      summary: hideSummary ? null : explanation.summary,
      // Only the advice for results that need attention, to keep tokens low.
      attention: explanation.tests
        .filter((test) => needsAttention(test.status) && !test.sensitive && !sensitiveNames.has(test.name))
        .map(({ name, whatThisMeans, foodSuggestions, lifestyleTips }) => ({ name, whatThisMeans, foodSuggestions, lifestyleTips })),
    },
  };
}

/** Replies written by code (never by AI) for crisis and sensitive questions. */
const FIXED_REPLIES: ReadonlySet<string> = new Set([SELF_HARM_REPLY, EMERGENCY_REPLY, SENSITIVE_TEXT.CHAT_REPLY]);

/**
 * Tells whether a question gets a fixed reply without AI (self-harm, emergency, sensitive topic).
 * @param question - The patient's question
 * @returns True when no AI may see it
 */
function isFixedReplyQuestion(question: string): boolean {
  return SELF_HARM_PATTERN.test(question) || EMERGENCY_PATTERN.test(question) || SENSITIVE_QUESTION_PATTERN.test(question);
}

/**
 * The earlier messages Gemini may see: the last few, without crisis or sensitive questions and
 * their fixed replies (they were never meant for the AI).
 * @param history - Every earlier message
 * @returns The messages to send, as role and text only
 */
function historyForAi(history: ChatMessage[]): { role: ChatMessage['role']; text: string }[] {
  return history
    .filter((message) => (message.role === CHAT_ROLE.USER ? !isFixedReplyQuestion(message.text) : !FIXED_REPLIES.has(message.text)))
    .slice(-CHAT_LIMITS.HISTORY_SENT)
    .map(({ role, text }) => ({ role, text }));
}

/**
 * Gets the answer to one question: a fixed emergency reply when the question may describe an
 * emergency (checked by code, no AI call), otherwise Gemini's answer from the report values and
 * the trusted passages found for the question (only among the pages matched to this report).
 * @param report - The saved report
 * @param history - Earlier messages
 * @param question - The new question
 * @returns The answer text and the sources it is based on
 * @throws {AppError} 502 when the knowledge library or Gemini cannot answer
 */
async function answerQuestion(
  report: ExtractedReport,
  history: ChatMessage[],
  question: string,
): Promise<{ text: string; sources: ExplanationSource[] }> {
  if (SELF_HARM_PATTERN.test(question)) return { text: SELF_HARM_REPLY, sources: [] };
  if (EMERGENCY_PATTERN.test(question)) return { text: EMERGENCY_REPLY, sources: [] };
  // HIV, hepatitis, pregnancy, cancer, genetic questions: fixed reply, no AI.
  if (SENSITIVE_QUESTION_PATTERN.test(question)) return { text: SENSITIVE_TEXT.CHAT_REPLY, sources: [] };

  try {
    const explanation = await readReportDocument<Explanation>(report.id, REPORT_DOCUMENT.EXPLANATION);
    const reportPages = [...new Set((explanation?.tests ?? []).map((test) => test.sourceTestId).filter((id): id is string => Boolean(id)))];
    const personalValues = collectPersonalValues(report.data);
    // The question is embedded by the search, so names or phone numbers typed into it are removed first.
    const passages = await findSourcesForQuestion(scrubText(question, personalValues), reportPages);
    const passageById = new Map(passages.map((passage, index) => [`s${index + 1}`, passage]));

    // The privacy filter removes the patient's name, id, phone and other personal details, even inside text.
    const input = purifyForAi(
      {
        ...buildContext(report, explanation),
        sources: [...passageById].map(([id, passage]) => ({ id, from: `${passage.title} - ${passage.section}`, text: passage.text })),
        history: historyForAi(history),
        question,
      },
      personalValues,
    );
    const result = await generateJsonFromText<GeminiAnswer>({ prompt: QUESTION_PROMPT, input: JSON.stringify(input), schema: QUESTION_SCHEMA });
    // Only passages we actually gave count as sources.
    const cited = (result.data.usedSources ?? []).map((id) => passageById.get(id)).filter((passage): passage is FoundPassage => Boolean(passage));
    console.log(
      JSON.stringify({ level: 'info', message: 'Question answered', reportId: report.id, passagesFound: passages.length, passagesCited: cited.length, ...result.usage }),
    );
    // Safety rules: no diagnosis in either direction, no medicines, doses or remedies.
    const guarded = cleanText(result.data.answer);
    if (guarded.counts.diagnosis + guarded.counts.medicine > 0) {
      console.log(JSON.stringify({ level: 'warn', message: 'Safety rules removed text from answer', reportId: report.id, ...guarded.counts }));
    }
    if (!guarded.text) {
      const reply = guarded.counts.medicine > 0 && guarded.counts.diagnosis === 0 ? NO_MEDICINE_REPLY : NO_DIAGNOSIS_TEXT.CHAT_REPLY;
      return { text: reply, sources: [] };
    }
    return { text: guarded.text, sources: toSources(cited) };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Question could not be answered',
        reportId: report.id,
        geminiStatus: err instanceof GeminiError ? err.status : undefined,
        cause: err instanceof Error ? err.message : String(err),
      }),
    );
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.AI_UNAVAILABLE, AI_UNAVAILABLE_MESSAGE);
  }
}

/**
 * Answers a question about a report and saves both to the report's chat.
 * Waits for the answer (a few seconds), since the user is waiting for it.
 * @param id - Report id (already validated as a UUID)
 * @param question - The question (already validated)
 * @returns The saved question and answer messages
 * @throws {AppError} 404/409 when the report does not exist or is not read yet; 409 when another
 *   question is being answered or the question limit is reached; 502 when Gemini cannot answer
 */
export async function askQuestion(id: string, question: string): Promise<{ question: ChatMessage; answer: ChatMessage }> {
  const report = await getExtractedReportOrThrow(id);
  if (answeringIds.has(id)) {
    throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.QUESTION_IN_PROGRESS, 'Please wait for the current answer');
  }

  answeringIds.add(id);
  try {
    const messages = (await readReportDocument<Chat>(id, REPORT_DOCUMENT.CHAT))?.messages ?? [];
    if (messages.length + 2 > CHAT_LIMITS.MESSAGES_MAX) {
      throw new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.QUESTION_LIMIT, 'You have reached the question limit for this report');
    }
    const asked: ChatMessage = { role: CHAT_ROLE.USER, text: question, at: new Date().toISOString() };
    const { text, sources } = await answerQuestion(report, messages, question);
    const answer: ChatMessage = { role: CHAT_ROLE.ASSISTANT, text, at: new Date().toISOString(), ...(sources.length ? { sources } : {}) };
    await writeReportDocument(id, REPORT_DOCUMENT.CHAT, { reportId: id, messages: [...messages, asked, answer] } satisfies Chat);
    return { question: asked, answer };
  } finally {
    answeringIds.delete(id);
  }
}
