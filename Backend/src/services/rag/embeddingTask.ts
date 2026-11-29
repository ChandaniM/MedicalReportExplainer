/**
 * What a text is embedded for. Embedding models make slightly different embeddings for stored
 * passages and for search questions, which improves search quality.
 */
export const EMBEDDING_TASK = Object.freeze({
  DOCUMENT: 'document',
  QUERY: 'query',
} as const);
export type EmbeddingTask = (typeof EMBEDDING_TASK)[keyof typeof EMBEDDING_TASK];
