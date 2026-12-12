import { config } from '../../config/index.js';
import { EMBEDDING_TASK, type EmbeddingTask } from '../rag/embeddingTask.js';
import { GeminiError } from './geminiClient.js';

/** Most texts sent in one batch request. */
const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 4;
/** Rate limits (429) and server errors are retried; other errors are not. */
const RETRYABLE_STATUSES = new Set([429, 500, 503]);
const RATE_LIMIT_DELAY_MS = 10_000;

/** Gemini's names for what the text is for (stored passages vs. search questions). */
const GEMINI_TASK_TYPE: Record<EmbeddingTask, string> = {
  [EMBEDDING_TASK.DOCUMENT]: 'RETRIEVAL_DOCUMENT',
  [EMBEDDING_TASK.QUERY]: 'RETRIEVAL_QUERY',
};

/** Gemini's message for a daily (not per-minute) quota; retrying today cannot help. */
const DAILY_QUOTA_PATTERN = /per ?day/i;

/** The daily embedding quota is used up; try again after it resets (the free tier allows 1,000 a day). */
export class EmbeddingQuotaError extends GeminiError {
  /**
   * @param message - Gemini's explanation, including when to retry
   */
  constructor(message: string) {
    super(429, message);
    this.name = 'EmbeddingQuotaError';
  }
}

/** The parts of Gemini's batchEmbedContents response this client reads. */
interface BatchEmbedResponse {
  embeddings?: { values?: number[] }[];
  error?: { message?: string };
}

/**
 * Waits a number of milliseconds.
 * @param ms - How long to wait
 */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Embeds one batch, retrying rate limits and server errors with growing waits.
 * @param texts - Up to BATCH_SIZE texts
 * @param task - What the texts are for
 * @returns One embedding per text, in order
 * @throws {EmbeddingQuotaError} When the daily quota is used up (not retried)
 * @throws {GeminiError} On API errors, timeouts, or a wrong-sized answer
 */
async function embedBatch(texts: string[], task: EmbeddingTask): Promise<number[][]> {
  const embeddingModel = config.embedding.geminiModel;
  const { embeddingDimensions } = config.qdrant;
  const url = `${config.gemini.baseUrl}/models/${encodeURIComponent(embeddingModel)}:batchEmbedContents`;
  const body = JSON.stringify({
    requests: texts.map((text) => ({
      model: `models/${embeddingModel}`,
      content: { parts: [{ text }] },
      taskType: GEMINI_TASK_TYPE[task],
      outputDimensionality: embeddingDimensions,
    })),
  });

  for (let attempt = 1; ; attempt += 1) {
    let status = 0;
    let json: BatchEmbedResponse = {};
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.gemini.apiKey },
        body,
        signal: AbortSignal.timeout(config.gemini.timeoutMs),
      });
      status = res.status;
      json = (await res.json().catch(() => ({}))) as BatchEmbedResponse;
    } catch {
      status = 0;
    }

    if (status >= 200 && status < 300) {
      const vectors = (json.embeddings ?? []).map((embedding) => embedding.values ?? []);
      if (vectors.length !== texts.length || vectors.some((vector) => vector.length !== embeddingDimensions)) {
        throw new GeminiError(status, 'Gemini returned embeddings of the wrong count or size');
      }
      return vectors;
    }
    const message = json.error?.message ?? '';
    if (status === 429 && DAILY_QUOTA_PATTERN.test(message)) throw new EmbeddingQuotaError(message);
    const retryable = status === 0 || RETRYABLE_STATUSES.has(status);
    if (!retryable || attempt >= MAX_ATTEMPTS) {
      throw new GeminiError(status, json.error?.message ?? (status ? `Gemini returned HTTP ${status}` : 'Gemini could not be reached'));
    }
    // Rate limits need a longer pause than server hiccups.
    const base = status === 429 ? RATE_LIMIT_DELAY_MS : config.gemini.retryDelayMs;
    await sleep(base * 2 ** (attempt - 1));
  }
}

/**
 * Turns texts into embeddings with the Gemini API, in batches.
 * @param texts - Texts to embed
 * @param task - Whether they are stored passages or a search question
 * @returns One embedding per text, in the same order
 * @throws {GeminiError} When Gemini fails after retries
 */
export async function embedTextsWithGemini(texts: string[], task: EmbeddingTask): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += BATCH_SIZE) {
    vectors.push(...(await embedBatch(texts.slice(start, start + BATCH_SIZE), task)));
  }
  return vectors;
}
