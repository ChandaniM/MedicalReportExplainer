import { config } from '../../config/index.js';
import { EMBEDDING_TASK, type EmbeddingTask } from '../rag/embeddingTask.js';

/** Most texts sent in one request. */
const BATCH_SIZE = 32;
const REQUEST_TIMEOUT_MS = 120_000;
/** Pulling a model downloads it (~270 MB for nomic-embed-text), so allow plenty of time. */
const PULL_TIMEOUT_MS = 15 * 60_000;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;
const NOT_FOUND_STATUS = 404;

/**
 * nomic-embed-text expects every text to start with what it is for; without these prefixes its
 * search quality drops (see the model card on ollama.com/library/nomic-embed-text).
 */
const TASK_PREFIX: Record<EmbeddingTask, string> = {
  [EMBEDDING_TASK.DOCUMENT]: 'search_document: ',
  [EMBEDDING_TASK.QUERY]: 'search_query: ',
};

/** Error from the local Ollama server. */
export class OllamaError extends Error {
  /**
   * @param status - HTTP status, or 0 when Ollama could not be reached
   * @param message - What went wrong and how to fix it
   */
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'OllamaError';
  }
}

/**
 * Waits a number of milliseconds.
 * @param ms - How long to wait
 */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Embeds one batch with Ollama, retrying when it is unreachable or has a server error.
 * @param texts - Up to BATCH_SIZE texts (prefixes already added)
 * @returns One embedding per text, in order
 * @throws {OllamaError} When Ollama is not running, the model is missing, or the answer is wrong-sized
 */
async function embedBatch(texts: string[]): Promise<number[][]> {
  const { ollamaUrl, ollamaModel } = config.embedding;
  const { embeddingDimensions } = config.qdrant;

  for (let attempt = 1; ; attempt += 1) {
    let status = 0;
    let json: { embeddings?: number[][]; error?: string } = {};
    try {
      const res = await fetch(`${ollamaUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: ollamaModel, input: texts, truncate: true }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      status = res.status;
      json = (await res.json().catch(() => ({}))) as typeof json;
    } catch {
      status = 0;
    }

    if (status >= 200 && status < 300) {
      const vectors = json.embeddings ?? [];
      if (vectors.length !== texts.length || vectors.some((vector) => vector.length !== embeddingDimensions)) {
        throw new OllamaError(status, `Ollama returned embeddings of the wrong count or size (expected ${embeddingDimensions} numbers each)`);
      }
      return vectors;
    }
    if (status === NOT_FOUND_STATUS) {
      throw new OllamaError(status, `Ollama does not have the model "${ollamaModel}". Run npm run kb:init to download it.`);
    }
    if ((status === 0 || status >= 500) && attempt < MAX_ATTEMPTS) {
      await sleep(RETRY_DELAY_MS * attempt);
      continue;
    }
    throw new OllamaError(
      status,
      status === 0 ? `Ollama is not reachable at ${ollamaUrl}. Start it with: docker compose up -d ollama` : (json.error ?? `Ollama returned HTTP ${status}`),
    );
  }
}

/**
 * Turns texts into embeddings with the local Ollama model, in batches. Free, no daily limit,
 * and the text never leaves this machine.
 * @param texts - Texts to embed
 * @param task - Whether they are stored passages or a search question
 * @returns One embedding per text, in the same order
 * @throws {OllamaError} When Ollama is not running or the model is missing
 */
export async function embedTextsWithOllama(texts: string[], task: EmbeddingTask): Promise<number[][]> {
  const prefixed = texts.map((text) => `${TASK_PREFIX[task]}${text}`);
  const vectors: number[][] = [];
  for (let start = 0; start < prefixed.length; start += BATCH_SIZE) {
    vectors.push(...(await embedBatch(prefixed.slice(start, start + BATCH_SIZE))));
  }
  return vectors;
}

/**
 * Makes sure the embedding model is downloaded into Ollama (does nothing if it already is).
 * @throws {OllamaError} When Ollama is not running or the download fails
 */
export async function ensureOllamaModel(): Promise<void> {
  const { ollamaUrl, ollamaModel } = config.embedding;
  let res: Response;
  try {
    res = await fetch(`${ollamaUrl}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ollamaModel, stream: false }),
      signal: AbortSignal.timeout(PULL_TIMEOUT_MS),
    });
  } catch {
    throw new OllamaError(0, `Ollama is not reachable at ${ollamaUrl}. Start it with: docker compose up -d ollama`);
  }
  const json = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
  if (!res.ok || json.status !== 'success') {
    throw new OllamaError(res.status, json.error ?? `Could not download "${ollamaModel}" into Ollama`);
  }
}
