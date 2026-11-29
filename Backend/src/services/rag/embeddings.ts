import { config } from '../../config/index.js';
import { embedTextsWithGemini } from '../gemini/embeddingClient.js';
import { embedTextsWithOllama } from '../ollama/ollamaEmbeddingClient.js';
import type { EmbeddingTask } from './embeddingTask.js';

export { EMBEDDING_TASK, type EmbeddingTask } from './embeddingTask.js';

/**
 * Name of the model that makes embeddings right now, e.g. "ollama/nomic-embed-text".
 * Stored with every passage: embeddings from different models cannot be compared, so search
 * only uses passages from this model, and ingest re-embeds passages made by another one.
 * @returns Provider and model name
 */
export function currentEmbeddingModel(): string {
  const { provider, ollamaModel, geminiModel } = config.embedding;
  return provider === 'ollama' ? `ollama/${ollamaModel}` : `gemini/${geminiModel}`;
}

/**
 * Turns texts into embeddings with the configured provider (EMBEDDING_PROVIDER).
 * @param texts - Texts to embed
 * @param task - Whether they are stored passages or a search question
 * @returns One embedding per text, in the same order
 * @throws {OllamaError | GeminiError} When the provider fails
 */
export async function embedTexts(texts: string[], task: EmbeddingTask): Promise<number[][]> {
  return config.embedding.provider === 'ollama' ? embedTextsWithOllama(texts, task) : embedTextsWithGemini(texts, task);
}
