import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmbeddingQuotaError, embedTextsWithGemini as embedTexts } from '../src/services/gemini/embeddingClient.js';
import { EMBEDDING_TASK } from '../src/services/rag/embeddingTask.js';

const DIMS = 768;
/** A Gemini batch answer with one 768-number embedding per text. */
const answer = (count: number) => new Response(JSON.stringify({ embeddings: Array.from({ length: count }, () => ({ values: Array(DIMS).fill(0.1) })) }));

afterEach(() => vi.unstubAllGlobals());

describe('embedTextsWithGemini', () => {
  it('sends the texts with the task type and 768 dimensions, and returns one vector each', async () => {
    const fetchMock = vi.fn(async () => answer(2));
    vi.stubGlobal('fetch', fetchMock);

    const vectors = await embedTexts(['a', 'b'], EMBEDDING_TASK.DOCUMENT);
    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toHaveLength(DIMS);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents');
    expect(JSON.parse(init.body as string).requests[0]).toEqual({
      model: 'models/gemini-embedding-001',
      content: { parts: [{ text: 'a' }] },
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: DIMS,
    });
  });

  it('sends large inputs in batches of 50', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => answer(JSON.parse(init.body as string).requests.length));
    vi.stubGlobal('fetch', fetchMock);
    expect(await embedTexts(Array(120).fill('t'), EMBEDDING_TASK.DOCUMENT)).toHaveLength(120);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('retries a server error, then succeeds', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 503 })).mockResolvedValueOnce(answer(1));
    vi.stubGlobal('fetch', fetchMock);
    expect(await embedTexts(['a'], EMBEDDING_TASK.QUERY)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry a bad request', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'bad input' } }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(embedTexts(['a'], EMBEDDING_TASK.QUERY)).rejects.toThrow('bad input');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops at once, without retrying, when the daily quota is used up', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Embed content requests per day limit exceeded on Free Tier.' } }), { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(embedTexts(['a'], EMBEDDING_TASK.DOCUMENT)).rejects.toBeInstanceOf(EmbeddingQuotaError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects embeddings of the wrong size', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ embeddings: [{ values: [1, 2, 3] }] }))));
    await expect(embedTexts(['a'], EMBEDDING_TASK.QUERY)).rejects.toThrow(/wrong count or size/);
  });
});
