import type { QdrantClient } from '@qdrant/js-client-rest';
import { chunkDocument, documentHash } from './chunker.js';
import { currentEmbeddingModel, EMBEDDING_TASK, embedTexts } from './embeddings.js';
import { getStoredFingerprint, replaceTestPassages } from './knowledgeStore.js';
import type { LabTestDocument } from './medlineplusParser.js';

/** What happened to one page. */
export interface IngestResult {
  /** "unchanged" = same content, already embedded by the current model, so nothing was done. */
  result: 'stored' | 'unchanged';
  /** Passages stored (0 when unchanged). */
  passages: number;
}

/**
 * Splits one collected page into passages, embeds them with the current model, and stores them
 * in Qdrant, replacing the page's old passages. Skips the page when its content and model did
 * not change. Used by `npm run kb:ingest` (the knowledge-setup container).
 * @param client - Qdrant client
 * @param doc - The cleaned MedlinePlus page
 * @param options - refresh: embed again even when unchanged
 * @returns Whether it was stored, and how many passages
 * @throws {Error} When embedding or Qdrant fails
 */
export async function ingestDocument(client: QdrantClient, doc: LabTestDocument, options: { refresh?: boolean } = {}): Promise<IngestResult> {
  const model = currentEmbeddingModel();
  const stored = options.refresh ? null : await getStoredFingerprint(client, doc.testId);
  if (stored?.docHash === documentHash(doc) && stored.embeddingModel === model) {
    return { result: 'unchanged', passages: 0 };
  }
  const chunks = chunkDocument(doc, model);
  const vectors = await embedTexts(
    chunks.map((chunk) => chunk.embedText),
    EMBEDDING_TASK.DOCUMENT,
  );
  await replaceTestPassages(client, doc.testId, chunks, vectors);
  return { result: 'stored', passages: chunks.length };
}
