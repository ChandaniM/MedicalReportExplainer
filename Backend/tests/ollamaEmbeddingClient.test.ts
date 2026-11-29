import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedTextsWithOllama, ensureOllamaModel, OllamaError } from '../src/services/ollama/ollamaEmbeddingClient.js';
import { EMBEDDING_TASK } from '../src/services/rag/embeddingTask.js';

const DIMS = 768;
/** An Ollama /api/embed answer with one 768-number embedding per text. */
const answer = (count: number) => new Response(JSON.stringify({ embeddings: Array.from({ length: count }, () => Array(DIMS).fill(0.1)) }));
/** The JSON body of the n-th fetch call. */
const sentBody = (fetchMock: ReturnType<typeof vi.fn>, n = 0) => JSON.parse((fetchMock.mock.calls[n] as unknown as [string, RequestInit])[1].body as string);

afterEach(() => vi.unstubAllGlobals());

describe('embedTextsWithOllama', () => {
  it('adds the nomic task prefix, calls the local Ollama, and returns one 768-number vector each', async () => {
    const fetchMock = vi.fn(async () => answer(2));
    vi.stubGlobal('fetch', fetchMock);

    const vectors = await embedTextsWithOllama(['Low hemoglobin', 'High TSH'], EMBEDDING_TASK.DOCUMENT);
    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toHaveLength(DIMS);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://localhost:11434/api/embed');
    expect(sentBody(fetchMock)).toEqual({
      model: 'nomic-embed-text',
      input: ['search_document: Low hemoglobin', 'search_document: High TSH'],
      truncate: true,
    });
  });

  it('uses the query prefix for search questions', async () => {
    const fetchMock = vi.fn(async () => answer(1));
    vi.stubGlobal('fetch', fetchMock);
    await embedTextsWithOllama(['low Hb'], EMBEDDING_TASK.QUERY);
    expect(sentBody(fetchMock).input).toEqual(['search_query: low Hb']);
  });

  it('sends large inputs in batches of 32', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => answer(JSON.parse(init.body as string).input.length));
    vi.stubGlobal('fetch', fetchMock);
    expect(await embedTextsWithOllama(Array(70).fill('t'), EMBEDDING_TASK.DOCUMENT)).toHaveLength(70);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('says how to start Ollama when it is not running', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    const result = embedTextsWithOllama(['a'], EMBEDDING_TASK.QUERY).catch((err: unknown) => err);
    await vi.runAllTimersAsync();
    const err = await result;
    vi.useRealTimers();
    expect(err).toBeInstanceOf(OllamaError);
    expect((err as Error).message).toMatch(/docker compose up -d ollama/);
  });

  it('says how to download the model when Ollama does not have it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'model not found' }), { status: 404 })));
    await expect(embedTextsWithOllama(['a'], EMBEDDING_TASK.QUERY)).rejects.toThrow(/npm run kb:init/);
  });

  it('rejects embeddings of the wrong size', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ embeddings: [[1, 2, 3]] }))));
    await expect(embedTextsWithOllama(['a'], EMBEDDING_TASK.QUERY)).rejects.toThrow(/wrong count or size/);
  });
});

describe('ensureOllamaModel', () => {
  it('asks Ollama to download the model', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: 'success' })));
    vi.stubGlobal('fetch', fetchMock);
    await ensureOllamaModel();
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://localhost:11434/api/pull');
    expect(sentBody(fetchMock)).toEqual({ model: 'nomic-embed-text', stream: false });
  });

  it('fails clearly when the download fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'no space left' }), { status: 500 })));
    await expect(ensureOllamaModel()).rejects.toThrow('no space left');
  });
});
