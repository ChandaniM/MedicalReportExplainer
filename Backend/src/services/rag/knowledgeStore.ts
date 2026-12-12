import { QdrantClient } from '@qdrant/js-client-rest';
import { config } from '../../config/index.js';
import type { KnowledgeChunk, KnowledgePayload } from './chunker.js';

/** How closeness between embeddings is measured. Cosine suits text embeddings. */
const DISTANCE = 'Cosine';

/**
 * Fields stored with every passage that searches filter on, and their index type.
 * - testId: which lab test page the passage came from (e.g. "hemoglobin-test")
 * - source: where the text came from (e.g. "medlineplus")
 * - sampleType: blood, urine, stool, ... (so a urine question can search urine tests only)
 * - reviewed: true once a doctor approved it (unreviewed passages are never shown to real users)
 * - embeddingModel: which model made the embedding (only same-model passages can be compared)
 */
export const KNOWLEDGE_INDEXES = Object.freeze({
  testId: 'keyword',
  source: 'keyword',
  sampleType: 'keyword',
  reviewed: 'bool',
  embeddingModel: 'keyword',
} as const);

/** What ensureKnowledgeCollection did. */
export type EnsureResult = 'created' | 'exists';

/**
 * Creates the Qdrant client for the knowledge library.
 * @returns A client pointed at QDRANT_URL
 */
export function createKnowledgeClient(): QdrantClient {
  return new QdrantClient({ url: config.qdrant.url, apiKey: config.qdrant.apiKey });
}

let sharedClient: QdrantClient | null = null;

/**
 * The one Qdrant client the API uses, created on first use.
 * @returns The shared client
 */
export function getKnowledgeClient(): QdrantClient {
  sharedClient ??= createKnowledgeClient();
  return sharedClient;
}

/**
 * Makes sure the knowledge library (Qdrant collection) exists with the right embedding size,
 * plus the filter indexes. Safe to run again: an existing, matching collection is kept, and only
 * filter indexes it is missing are added.
 * @param client - Qdrant client
 * @returns "created" when it was made now, "exists" when it was already there
 * @throws {Error} When the collection exists with a different embedding size (it would need rebuilding)
 */
export async function ensureKnowledgeCollection(client: QdrantClient): Promise<EnsureResult> {
  const { collection, embeddingDimensions } = config.qdrant;
  const { exists } = await client.collectionExists(collection);

  if (exists) {
    const info = await client.getCollection(collection);
    const vectors = info.config.params.vectors;
    const size = vectors && 'size' in vectors ? vectors.size : undefined;
    if (size !== embeddingDimensions) {
      throw new Error(
        `Collection "${collection}" stores ${size}-number embeddings but EMBEDDING_DIMENSIONS is ${embeddingDimensions}. ` +
          'Delete the collection and rebuild the library, or change EMBEDDING_DIMENSIONS back.',
      );
    }
    await createMissingIndexes(client, Object.keys(info.payload_schema ?? {}));
    return 'exists';
  }

  await client.createCollection(collection, { vectors: { size: embeddingDimensions, distance: DISTANCE } });
  await createMissingIndexes(client, []);
  return 'created';
}

/**
 * Adds the filter indexes the collection does not have yet.
 * @param client - Qdrant client
 * @param existing - Names of fields that already have an index
 */
async function createMissingIndexes(client: QdrantClient, existing: string[]): Promise<void> {
  for (const [field, type] of Object.entries(KNOWLEDGE_INDEXES)) {
    if (existing.includes(field)) continue;
    await client.createPayloadIndex(config.qdrant.collection, { field_name: field, field_schema: type, wait: true });
  }
}

/** What is stored about a test page, to tell whether it must be embedded again. */
export interface StoredFingerprint {
  docHash: string | null;
  embeddingModel: string | null;
}

/**
 * Reads the stored fingerprint of a test page: its content hash and the model that embedded it.
 * @param client - Qdrant client
 * @param testId - Lab test id
 * @returns The fingerprint, or null when the test is not in the library yet
 */
export async function getStoredFingerprint(client: QdrantClient, testId: string): Promise<StoredFingerprint | null> {
  const { points } = await client.scroll(config.qdrant.collection, {
    filter: { must: [{ key: 'testId', match: { value: testId } }] },
    limit: 1,
    with_payload: ['docHash', 'embeddingModel'],
    with_vector: false,
  });
  const payload = points[0]?.payload;
  if (!payload) return null;
  return {
    docHash: typeof payload.docHash === 'string' ? payload.docHash : null,
    embeddingModel: typeof payload.embeddingModel === 'string' ? payload.embeddingModel : null,
  };
}

/**
 * Replaces all passages of one test with new ones (old passages are removed first, so a page
 * that got shorter leaves nothing behind).
 * @param client - Qdrant client
 * @param testId - Lab test id
 * @param chunks - The test's passages
 * @param vectors - One embedding per passage, same order
 * @throws {Error} When the numbers of passages and embeddings differ
 */
export async function replaceTestPassages(client: QdrantClient, testId: string, chunks: KnowledgeChunk[], vectors: number[][]): Promise<void> {
  if (chunks.length !== vectors.length) throw new Error('Each passage needs exactly one embedding');
  const { collection } = config.qdrant;
  await client.delete(collection, { wait: true, filter: { must: [{ key: 'testId', match: { value: testId } }] } });
  if (chunks.length === 0) return;
  await client.upsert(collection, {
    wait: true,
    points: chunks.map((chunk, index) => ({ id: chunk.id, vector: vectors[index]!, payload: { ...chunk.payload } })),
  });
}

/** Options for a knowledge search. */
export interface SearchOptions {
  /** How many passages to return. */
  limit: number;
  /** Only passages embedded by this model (the one that embedded the question). */
  embeddingModel: string;
  /** Only passages from these tests. */
  testIds?: string[];
  /** Only passages a doctor has approved (use for real users). */
  reviewedOnly?: boolean;
}

/** One passage found by a search, with how close it is (1 = same meaning). */
export interface FoundPassage extends KnowledgePayload {
  score: number;
}

/**
 * Finds the passages closest in meaning to an embedded question.
 * @param client - Qdrant client
 * @param vector - Embedding of the question
 * @param options - Result count and filters
 * @returns The closest passages, best first
 */
export async function searchPassages(client: QdrantClient, vector: number[], options: SearchOptions): Promise<FoundPassage[]> {
  const must = [
    { key: 'embeddingModel', match: { value: options.embeddingModel } },
    ...(options.testIds?.length ? [{ key: 'testId', match: { any: options.testIds } }] : []),
    ...(options.reviewedOnly ? [{ key: 'reviewed', match: { value: true } }] : []),
  ];
  const { points } = await client.query(config.qdrant.collection, {
    query: vector,
    limit: options.limit,
    with_payload: true,
    filter: { must },
  });
  return points.map((point) => ({ ...(point.payload as unknown as KnowledgePayload), score: point.score }));
}

/** Most points read per page when listing the library. */
const SCROLL_PAGE_SIZE = 500;

/**
 * Lists every test page in the library (title and other names), for matching report names.
 * @param client - Qdrant client
 * @param embeddingModel - Only pages embedded by this model
 * @returns One entry per test page
 */
export async function listLibraryPages(
  client: QdrantClient,
  embeddingModel: string,
): Promise<{ testId: string; title: string; otherNames: string[] }[]> {
  const pages = new Map<string, { testId: string; title: string; otherNames: string[] }>();
  let offset: string | number | Record<string, unknown> | null | undefined;
  do {
    const result = await client.scroll(config.qdrant.collection, {
      filter: { must: [{ key: 'embeddingModel', match: { value: embeddingModel } }] },
      limit: SCROLL_PAGE_SIZE,
      offset: offset ?? undefined,
      with_payload: ['testId', 'title', 'otherNames'],
      with_vector: false,
    });
    for (const point of result.points) {
      const payload = point.payload as { testId?: string; title?: string; otherNames?: string[] } | undefined;
      if (payload?.testId && payload.title && !pages.has(payload.testId)) {
        pages.set(payload.testId, { testId: payload.testId, title: payload.title, otherNames: payload.otherNames ?? [] });
      }
    }
    offset = result.next_page_offset as typeof offset;
  } while (offset !== null && offset !== undefined);
  return [...pages.values()];
}
