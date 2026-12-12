import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoundPassage } from '../src/services/rag/knowledgeStore.js';

const mocks = vi.hoisted(() => ({ embedTexts: vi.fn(), searchPassages: vi.fn(), listLibraryPages: vi.fn() }));
vi.mock('../src/services/rag/embeddings.js', () => ({
  EMBEDDING_TASK: { DOCUMENT: 'document', QUERY: 'query' },
  currentEmbeddingModel: () => 'ollama/nomic-embed-text',
  embedTexts: mocks.embedTexts,
}));
vi.mock('../src/services/rag/knowledgeStore.js', () => ({
  getKnowledgeClient: () => ({}),
  searchPassages: mocks.searchPassages,
  listLibraryPages: mocks.listLibraryPages,
}));

const { clearNameIndex, findSourcesForQuestion, findSourcesForTests, testQuery } = await import('../src/services/rag/sourceMatcher.js');

const LIBRARY = [
  { testId: 'hemoglobin-test', title: 'Hemoglobin Test', otherNames: ['Hb', 'Hgb'] },
  { testId: 'haptoglobin-hp-test', title: 'Haptoglobin (HP) Test', otherNames: [] },
  { testId: 'white-blood-count-wbc', title: 'White Blood Count (WBC)', otherNames: ['WBC count'] },
  { testId: 'blood-glucose-test', title: 'Blood Glucose Test', otherNames: ['fasting blood sugar (FBS)'] },
  { testId: 'diabetes-tests', title: 'Diabetes Tests', otherNames: ['fasting blood sugar'] },
];

/** A found passage with only the fields the matcher reads. */
const found = (testId: string, score: number, section = 'What do the results mean?') => ({ testId, score, section }) as FoundPassage;

beforeEach(() => {
  mocks.embedTexts.mockReset();
  mocks.searchPassages.mockReset();
  mocks.listLibraryPages.mockReset().mockResolvedValue(LIBRARY);
  clearNameIndex();
});

describe('testQuery', () => {
  it('asks about the test, its section, and the result direction', () => {
    expect(testQuery({ name: 'HGB', section: 'Haematology', status: 'low' })).toBe('HGB (Haematology) test: what does a low result mean?');
    expect(testQuery({ name: 'TSH', section: null, status: 'unknown' })).toBe('TSH test: what does a result mean?');
  });
});

describe('findSourcesForTests', () => {
  it('matches by name (never a look-alike), then searches only inside that page: 3 passages for attention, 1 for normal', async () => {
    mocks.embedTexts.mockResolvedValue([[0.1], [0.2]]);
    mocks.searchPassages.mockImplementation(async (_client: unknown, _vector: unknown, options: { testIds: string[]; limit: number }) =>
      Array.from({ length: options.limit }, (_, i) => found(options.testIds[0]!, 0.8 - i / 100)),
    );

    const result = await findSourcesForTests([
      { name: 'HEMOGLOBIN (HB)', section: 'Haematology', status: 'low' },
      { name: 'TLC', section: null, status: 'normal' },
    ]);

    expect(result.map((match) => match.testId)).toEqual(['hemoglobin-test', 'white-blood-count-wbc']);
    expect(result.map((match) => match.passages.length)).toEqual([3, 1]);
    expect(mocks.embedTexts).toHaveBeenCalledTimes(1);
    expect(mocks.searchPassages).toHaveBeenCalledWith({}, [0.1], { limit: 3, embeddingModel: 'ollama/nomic-embed-text', testIds: ['hemoglobin-test'] });
  });

  it('gives no source to a test whose name is not in the library, without any search', async () => {
    const result = await findSourcesForTests([{ name: 'Pus Cells', section: 'Urine Routine', status: 'abnormal' }]);
    expect(result).toEqual([{ testId: null, passages: [] }]);
    expect(mocks.embedTexts).not.toHaveBeenCalled();
    expect(mocks.searchPassages).not.toHaveBeenCalled();
  });

  it('lets the best passage decide when a name fits two pages', async () => {
    mocks.embedTexts.mockResolvedValue([[0.1]]);
    mocks.searchPassages.mockResolvedValue([found('diabetes-tests', 0.79), found('blood-glucose-test', 0.75), found('diabetes-tests', 0.7)]);
    const [match] = await findSourcesForTests([{ name: 'Fasting Blood Sugar', section: null, status: 'high' }]);
    expect(match).toMatchObject({ testId: 'diabetes-tests' });
    expect(match!.passages.every((passage) => passage.testId === 'diabetes-tests')).toBe(true);
    expect(mocks.searchPassages.mock.calls[0]![2].testIds.sort()).toEqual(['blood-glucose-test', 'diabetes-tests']);
  });

  it('reads the library page list once and reuses it', async () => {
    mocks.embedTexts.mockResolvedValue([[0.1]]);
    mocks.searchPassages.mockResolvedValue([found('hemoglobin-test', 0.8)]);
    await findSourcesForTests([{ name: 'Hb', section: null, status: 'normal' }]);
    await findSourcesForTests([{ name: 'Hb', section: null, status: 'normal' }]);
    expect(mocks.listLibraryPages).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a report without tests', async () => {
    expect(await findSourcesForTests([])).toEqual([]);
    expect(mocks.listLibraryPages).not.toHaveBeenCalled();
  });
});

describe('findSourcesForQuestion', () => {
  it('searches only the report’s pages and drops weak matches', async () => {
    mocks.embedTexts.mockResolvedValue([[0.3]]);
    mocks.searchPassages.mockResolvedValue([found('hemoglobin-test', 0.74), found('hemoglobin-test', 0.41)]);

    const result = await findSourcesForQuestion('why is my Hb low?', ['hemoglobin-test', 'cbc']);
    expect(mocks.searchPassages).toHaveBeenCalledWith({}, [0.3], {
      limit: 4,
      embeddingModel: 'ollama/nomic-embed-text',
      testIds: ['hemoglobin-test', 'cbc'],
    });
    expect(result).toHaveLength(1);
  });

  it('searches the whole library when the report has no matched pages yet', async () => {
    mocks.embedTexts.mockResolvedValue([[0.3]]);
    mocks.searchPassages.mockResolvedValue([]);
    await findSourcesForQuestion('what is a CBC?', []);
    expect(mocks.searchPassages).toHaveBeenCalledWith({}, [0.3], expect.objectContaining({ testIds: undefined }));
  });
});
