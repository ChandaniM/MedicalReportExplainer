import type { QdrantClient } from '@qdrant/js-client-rest';
import { currentEmbeddingModel, EMBEDDING_TASK, embedTexts } from './embeddings.js';
import { type FoundPassage, type SearchOptions, searchPassages } from './knowledgeStore.js';

/**
 * Finds the knowledge-library passages closest in meaning to a question or test name:
 * embeds the question (with the configured model), then asks Qdrant for the nearest passages
 * that were embedded by the same model.
 * @param client - Qdrant client
 * @param question - What to look up, e.g. "hemoglobin low" or "what should I eat for low iron?"
 * @param options - Result count and filters
 * @returns The closest passages, best first, each with its source and score
 * @throws {OllamaError | GeminiError} When the question cannot be embedded
 */
export async function findPassages(
  client: QdrantClient,
  question: string,
  options: Omit<SearchOptions, 'embeddingModel'>,
): Promise<FoundPassage[]> {
  const [vector] = await embedTexts([question], EMBEDDING_TASK.QUERY);
  return searchPassages(client, vector!, { ...options, embeddingModel: currentEmbeddingModel() });
}
