import { config } from '../../config/index.js';
import type { TestStatus } from '../../types/explanation.js';
import { needsAttention } from '../rules/testStatus.js';
import { currentEmbeddingModel, EMBEDDING_TASK, embedTexts } from './embeddings.js';
import { type FoundPassage, getKnowledgeClient, listLibraryPages, searchPassages } from './knowledgeStore.js';
import { TestNameIndex } from './testNameIndex.js';

/** How long the list of library pages is reused before it is read again from Qdrant. */
const NAME_INDEX_TTL_MS = 60 * 60 * 1000;
/** Passages given to the AI for a result that needs attention, and for a normal one. */
const PASSAGES_FOR_ATTENTION = 3;
const PASSAGES_FOR_NORMAL = 1;
/** Passages given to the AI with a chat question. */
const PASSAGES_FOR_QUESTION = 4;

/** Words used in the search for each status, so the "what do the results mean" passages rank high. */
const STATUS_WORDS: Record<TestStatus, string> = {
  normal: 'normal',
  high: 'high',
  low: 'low',
  abnormal: 'abnormal',
  unknown: '',
};

/** The library page matched to one test, and the passages to explain it from. */
export interface TestSources {
  /** MedlinePlus page id, or null when no page matched well enough. */
  testId: string | null;
  passages: FoundPassage[];
}

/** What the matcher needs to know about a test. */
export interface TestToMatch {
  name: string;
  section: string | null;
  status: TestStatus;
}

/**
 * Builds the search text for one test, e.g. "Hemoglobin (Haematology) test: what does a low result mean?".
 * @param test - The test from the report
 * @returns The search text
 */
export function testQuery(test: TestToMatch): string {
  const section = test.section ? ` (${test.section})` : '';
  const status = STATUS_WORDS[test.status];
  return `${test.name}${section} test: what does a ${status ? `${status} ` : ''}result mean?`;
}

let cachedIndex: { index: TestNameIndex; builtAt: number; model: string } | null = null;

/**
 * The name index of the library, built from Qdrant and reused for an hour.
 * @returns The index for the current embedding model
 */
async function getNameIndex(): Promise<TestNameIndex> {
  const model = currentEmbeddingModel();
  if (!cachedIndex || cachedIndex.model !== model || Date.now() - cachedIndex.builtAt > NAME_INDEX_TTL_MS) {
    cachedIndex = { index: new TestNameIndex(await listLibraryPages(getKnowledgeClient(), model)), builtAt: Date.now(), model };
  }
  return cachedIndex.index;
}

/** Forgets the cached name index (used by tests and after the library is refilled). */
export function clearNameIndex(): void {
  cachedIndex = null;
}

/**
 * Finds the trusted passages to explain each test from. A test is matched to its MedlinePlus page
 * by NAME (title, other names, Indian report names), never by meaning alone, so look-alike names
 * cannot be confused. Meaning search then picks the most relevant passages inside that page.
 * A test whose name is not known gets no passages (the app then says "ask your doctor").
 * @param tests - The tests on the report, with their code-decided status
 * @returns One result per test, same order
 * @throws {OllamaError | GeminiError} When the embedding model fails
 * @throws {Error} When the knowledge library (Qdrant) cannot be reached
 */
export async function findSourcesForTests(tests: TestToMatch[]): Promise<TestSources[]> {
  if (tests.length === 0) return [];
  const index = await getNameIndex();
  const matched = tests.map((test) => ({ test, pages: index.match(test.name) })).filter(({ pages }) => pages.length > 0);
  if (matched.length === 0) return tests.map(() => ({ testId: null, passages: [] }));

  // One embedding batch for all matched tests.
  const vectors = await embedTexts(matched.map(({ test }) => testQuery(test)), EMBEDDING_TASK.QUERY);
  const client = getKnowledgeClient();
  const embeddingModel = currentEmbeddingModel();
  const byTest = new Map<TestToMatch, TestSources>();

  await Promise.all(
    matched.map(async ({ test, pages }, i) => {
      const limit = needsAttention(test.status) ? PASSAGES_FOR_ATTENTION : PASSAGES_FOR_NORMAL;
      const found = await searchPassages(client, vectors[i]!, { limit: limit * pages.length, embeddingModel, testIds: pages });
      // When a name fits more than one page, the page with the best passage wins.
      const testId = found[0]?.testId ?? null;
      byTest.set(test, { testId, passages: found.filter((passage) => passage.testId === testId).slice(0, limit) });
    }),
  );
  return tests.map((test) => byTest.get(test) ?? { testId: null, passages: [] });
}

/**
 * Finds the trusted passages to answer a chat question from, only among the library pages matched
 * to this report's tests (so answers stay about this report).
 * @param question - The patient's question
 * @param testIds - Library pages matched to the report's tests (empty = search the whole library)
 * @returns The closest passages that reach RAG_MIN_SCORE, best first
 * @throws {OllamaError | GeminiError} When the embedding model fails
 * @throws {Error} When the knowledge library (Qdrant) cannot be reached
 */
export async function findSourcesForQuestion(question: string, testIds: string[]): Promise<FoundPassage[]> {
  const [vector] = await embedTexts([question], EMBEDDING_TASK.QUERY);
  const found = await searchPassages(getKnowledgeClient(), vector!, {
    limit: PASSAGES_FOR_QUESTION,
    embeddingModel: currentEmbeddingModel(),
    testIds: testIds.length > 0 ? testIds : undefined,
  });
  return found.filter((passage) => passage.score >= config.qdrant.minScore);
}
