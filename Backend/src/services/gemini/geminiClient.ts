import { config } from '../../config/index.js';

const RETRYABLE_STATUSES = new Set([500, 503]);
const MAX_RETRIES = 2;
const FINISH_REASON_STOP = 'STOP';

/** Error from the Gemini API, carrying its HTTP status (0 when no response). */
export class GeminiError extends Error {
  /**
   * @param status - HTTP status from Gemini, or 0 for timeouts/network failures
   * @param message - What went wrong (safe to log; never contains the API key)
   */
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

/** Token counts Gemini reports for one request. */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
}

/** Input for one structured-output request with an attached file. */
export interface GenerateJsonInput {
  file: Buffer;
  mimeType: string;
  prompt: string;
  schema: object;
}

/** Input for one structured-output request with text only (no file). */
export interface GenerateJsonFromTextInput {
  prompt: string;
  /** The data the prompt works on, e.g. a JSON string. */
  input: string;
  schema: object;
}

/** One part of a Gemini message: text or an inline file. */
type ContentPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Parsed JSON answer plus token usage. */
export interface GenerateJsonResult<T> {
  data: T;
  model: string;
  usage: TokenUsage;
}

/** The parts of Gemini's generateContent response this client reads. */
interface GenerateContentResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: { message?: string };
}

/**
 * Waits before a retry.
 * @param ms - Milliseconds to wait
 */
async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sends one generateContent request, with a timeout.
 * @param body - Request body
 * @returns Status and parsed JSON body
 * @throws {GeminiError} status 0 on timeout or network failure
 */
async function postGenerateContent(body: object): Promise<{ status: number; json: GenerateContentResponse }> {
  const url = `${config.gemini.baseUrl}/models/${encodeURIComponent(config.gemini.model)}:generateContent`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.gemini.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.gemini.timeoutMs),
    });
    const json = (await res.json().catch(() => ({}))) as GenerateContentResponse;
    return { status: res.status, json };
  } catch (err) {
    const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'could not be reached';
    throw new GeminiError(0, `Gemini ${reason}`);
  }
}

/**
 * Sends a file and a prompt to Gemini and returns its answer as typed JSON.
 * @param input - File bytes, its MIME type, the prompt, and the response schema
 * @returns Parsed JSON, the model used, and token usage
 * @throws {GeminiError} On API errors, timeouts, truncated answers, or invalid JSON
 */
export async function generateJsonFromFile<T>(input: GenerateJsonInput): Promise<GenerateJsonResult<T>> {
  return generateJson<T>(
    [{ inlineData: { mimeType: input.mimeType, data: input.file.toString('base64') } }, { text: input.prompt }],
    input.schema,
  );
}

/**
 * Sends a prompt and some text input (no file) to Gemini and returns its answer as typed JSON.
 * @param input - The prompt, the input text, and the response schema
 * @returns Parsed JSON, the model used, and token usage
 * @throws {GeminiError} On API errors, timeouts, truncated answers, or invalid JSON
 */
export async function generateJsonFromText<T>(input: GenerateJsonFromTextInput): Promise<GenerateJsonResult<T>> {
  return generateJson<T>([{ text: input.prompt }, { text: input.input }], input.schema);
}

/**
 * Sends one structured-output request to Gemini and returns its answer as typed JSON.
 * Token savers: fixed JSON schema (no prose), temperature 0, minimal thinking, and
 * output cap from config. Retries server errors (500/503) with backoff; never retries
 * 4xx such as 429, since those would fail again and use quota.
 * @param parts - Message parts (text and/or inline file)
 * @param schema - Response schema Gemini must follow
 * @returns Parsed JSON, the model used, and token usage
 * @throws {GeminiError} On API errors, timeouts, truncated answers, or invalid JSON
 */
async function generateJson<T>(parts: ContentPart[], schema: object): Promise<GenerateJsonResult<T>> {
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: config.gemini.maxOutputTokens,
      responseMimeType: 'application/json',
      responseSchema: schema,
      thinkingConfig: { thinkingLevel: config.gemini.thinkingLevel },
    },
  };

  let attempt = 0;
  let response = await postGenerateContent(body);
  while (RETRYABLE_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
    attempt += 1;
    await sleep(config.gemini.retryDelayMs * 2 ** (attempt - 1));
    response = await postGenerateContent(body);
  }

  const { status, json } = response;
  if (status < 200 || status >= 300) {
    throw new GeminiError(status, json.error?.message ?? `Gemini returned HTTP ${status}`);
  }

  const candidate = json.candidates?.[0];
  if (candidate?.finishReason !== FINISH_REASON_STOP) {
    throw new GeminiError(status, `Gemini stopped early (${candidate?.finishReason ?? 'no answer'})`);
  }

  const text = candidate.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new GeminiError(status, 'Gemini returned invalid JSON');
  }

  const usage = json.usageMetadata ?? {};
  return {
    data,
    model: config.gemini.model,
    usage: {
      inputTokens: usage.promptTokenCount ?? 0,
      outputTokens: usage.candidatesTokenCount ?? 0,
      thinkingTokens: usage.thoughtsTokenCount ?? 0,
      totalTokens: usage.totalTokenCount ?? 0,
    },
  };
}
