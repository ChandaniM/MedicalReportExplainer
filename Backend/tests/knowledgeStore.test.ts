import type { QdrantClient } from '@qdrant/js-client-rest';
import { describe, expect, it, vi } from 'vitest';
import { ensureKnowledgeCollection, replaceTestPassages, searchPassages } from '../src/services/rag/knowledgeStore.js';

/**
 * Builds a fake Qdrant client.
 * @param existingSize - Embedding size of an existing collection, or null when there is none
 */
function fakeClient(existingSize: number | null, existingIndexes: string[] = []) {
  return {
    collectionExists: vi.fn(async () => ({ exists: existingSize !== null })),
    getCollection: vi.fn(async () => ({
      config: { params: { vectors: { size: existingSize, distance: 'Cosine' } } },
      payload_schema: Object.fromEntries(existingIndexes.map((name) => [name, {}])),
    })),
    createCollection: vi.fn(async () => true),
    createPayloadIndex: vi.fn(async () => ({})),
  };
}

describe('ensureKnowledgeCollection', () => {
  it('creates the collection with 768-number cosine embeddings and the filter indexes', async () => {
    const client = fakeClient(null);
    expect(await ensureKnowledgeCollection(client as unknown as QdrantClient)).toBe('created');

    expect(client.createCollection).toHaveBeenCalledWith('medical_knowledge', { vectors: { size: 768, distance: 'Cosine' } });
    const indexed = client.createPayloadIndex.mock.calls.map((call) => (call as unknown as [string, { field_name: string; field_schema: string }])[1]);
    expect(indexed).toEqual([
      { field_name: 'testId', field_schema: 'keyword', wait: true },
      { field_name: 'source', field_schema: 'keyword', wait: true },
      { field_name: 'sampleType', field_schema: 'keyword', wait: true },
      { field_name: 'reviewed', field_schema: 'bool', wait: true },
      { field_name: 'embeddingModel', field_schema: 'keyword', wait: true },
    ]);
  });

  it('leaves a matching collection as it is', async () => {
    const client = fakeClient(768, ['testId', 'source', 'sampleType', 'reviewed', 'embeddingModel']);
    expect(await ensureKnowledgeCollection(client as unknown as QdrantClient)).toBe('exists');
    expect(client.createCollection).not.toHaveBeenCalled();
    expect(client.createPayloadIndex).not.toHaveBeenCalled();
  });

  it('adds only the filter indexes an existing collection is missing', async () => {
    const client = fakeClient(768, ['testId', 'source', 'sampleType', 'reviewed']);
    await ensureKnowledgeCollection(client as unknown as QdrantClient);
    expect(client.createPayloadIndex).toHaveBeenCalledTimes(1);
    expect(client.createPayloadIndex).toHaveBeenCalledWith('medical_knowledge', { field_name: 'embeddingModel', field_schema: 'keyword', wait: true });
  });

  it('refuses a collection built with a different embedding size', async () => {
    const client = fakeClient(3072);
    await expect(ensureKnowledgeCollection(client as unknown as QdrantClient)).rejects.toThrow(/3072-number embeddings but EMBEDDING_DIMENSIONS is 768/);
    expect(client.createCollection).not.toHaveBeenCalled();
  });
});

describe('replaceTestPassages', () => {
  it('removes the old passages of the test, then stores the new ones with their embeddings', async () => {
    const client = { delete: vi.fn(async () => ({})), upsert: vi.fn(async () => ({})) };
    const chunk = { id: 'id-1', embedText: 'x', payload: { testId: 'cbc', text: 'hello' } };
    await replaceTestPassages(client as unknown as QdrantClient, 'cbc', [chunk as never], [[0.1, 0.2]]);

    expect(client.delete).toHaveBeenCalledWith('medical_knowledge', { wait: true, filter: { must: [{ key: 'testId', match: { value: 'cbc' } }] } });
    expect(client.upsert).toHaveBeenCalledWith('medical_knowledge', {
      wait: true,
      points: [{ id: 'id-1', vector: [0.1, 0.2], payload: { testId: 'cbc', text: 'hello' } }],
    });
  });

  it('refuses mismatched passages and embeddings', async () => {
    await expect(replaceTestPassages({} as QdrantClient, 'cbc', [{} as never], [])).rejects.toThrow(/exactly one embedding/);
  });
});

describe('searchPassages', () => {
  it('returns passages with their score, only from the same embedding model, filtered by test and reviewed status', async () => {
    const client = { query: vi.fn(async () => ({ points: [{ id: 'a', score: 0.82, payload: { testId: 'cbc', text: 'Low hemoglobin…' } }] })) };
    const found = await searchPassages(client as unknown as QdrantClient, [0.1], {
      limit: 3,
      embeddingModel: 'ollama/nomic-embed-text',
      testIds: ['cbc'],
      reviewedOnly: true,
    });

    expect(found).toEqual([{ testId: 'cbc', text: 'Low hemoglobin…', score: 0.82 }]);
    expect(client.query).toHaveBeenCalledWith('medical_knowledge', {
      query: [0.1],
      limit: 3,
      with_payload: true,
      filter: {
        must: [
          { key: 'embeddingModel', match: { value: 'ollama/nomic-embed-text' } },
          { key: 'testId', match: { any: ['cbc'] } },
          { key: 'reviewed', match: { value: true } },
        ],
      },
    });
  });
});
