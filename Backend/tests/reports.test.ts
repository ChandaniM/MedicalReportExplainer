import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { config } from '../src/config/index.js';

const app = createApp();
const UPLOAD_URL = '/api/v1/reports/upload';
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const PDF_FILE = { filename: 'report.pdf', contentType: 'application/pdf' };

const EXTRACTED = {
  patient: { name: null, age: '45', sex: 'F', patientId: null },
  report: { lab: 'City Lab', reportType: 'CBC', collectedOn: null, reportedOn: '12/11/2026', doctor: null },
  tests: [{ section: 'Haematology', name: 'Hemoglobin', value: '11.2', unit: 'g/dL', range: '12-15', flag: 'LOW' }],
  notes: [],
};

/**
 * Makes `fetch` (used for Gemini) answer with the given responses, in order; the last one repeats.
 * @param responses - HTTP status and JSON body for each call
 * @returns The fetch mock
 */
function mockGemini(...responses: { status: number; body: unknown }[]) {
  const fn = vi.fn(async () => {
    const next = responses.length > 1 ? responses.shift()! : responses[0]!;
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** A successful Gemini answer containing the given data. */
const geminiOk = (data: unknown, finishReason = 'STOP') => ({
  status: 200,
  body: {
    candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] }, finishReason }],
    usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 120, totalTokenCount: 420 },
  },
});

/**
 * Waits for the background extraction to finish, by watching for its log line.
 * @param spy - console spy the log line is written to
 */
const waitForLog = (spy: ReturnType<typeof vi.spyOn>) => vi.waitFor(() => expect(spy).toHaveBeenCalled());

/** Reads the JSON file written next to a stored report. */
const readExtracted = async (id: string) =>
  JSON.parse(await readFile(path.join(config.uploadDir, `${id}.json`), 'utf8'));

/** Parses the single JSON log line passed to a console spy. */
const loggedLine = (spy: ReturnType<typeof vi.spyOn>) => JSON.parse(spy.mock.calls[0]![0] as string);

let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await rm(config.uploadDir, { recursive: true, force: true });
});

describe('GET /health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });
});

describe('POST /api/v1/reports/upload', () => {
  it.each([
    ['report.pdf', 'application/pdf', PDF],
    ['scan.jpg', 'image/jpeg', JPG],
    ['scan.png', 'image/png', PNG],
  ])('stores %s, answers at once, then writes the Gemini JSON next to it', async (filename, contentType, bytes) => {
    mockGemini(geminiOk(EXTRACTED));
    const res = await request(app).post(UPLOAD_URL).attach('file', bytes, { filename, contentType });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ originalName: filename, mimeType: contentType, sizeBytes: bytes.length });

    await waitForLog(logSpy);
    expect(loggedLine(logSpy)).toMatchObject({ message: 'Gemini returned JSON, saved', reportId: res.body.data.id, testsFound: 1 });
    const json = await readExtracted(res.body.data.id);
    expect(json).toMatchObject({ id: res.body.data.id, model: 'test-model', data: EXTRACTED });
    expect(json.usage).toEqual({ inputTokens: 300, outputTokens: 120, thinkingTokens: 0, totalTokens: 420 });
  });

  it('does not wait for Gemini before answering', async () => {
    let releaseGemini!: () => void;
    const geminiDone = new Promise<void>((resolve) => (releaseGemini = resolve));
    vi.stubGlobal('fetch', vi.fn(async () => {
      await geminiDone;
      const { status, body } = geminiOk(EXTRACTED);
      return new Response(JSON.stringify(body), { status });
    }));

    const res = await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    expect(res.status).toBe(201);
    expect(logSpy).not.toHaveBeenCalled();

    releaseGemini();
    await waitForLog(logSpy);
  });

  it('sends the file, prompt and token-saving settings to Gemini', async () => {
    const fetchMock = mockGemini(geminiOk(EXTRACTED));
    await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    await waitForLog(logSpy);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    expect(body.contents[0].parts[0].inlineData).toEqual({ mimeType: 'application/pdf', data: PDF.toString('base64') });
    expect(body.contents[0].parts[1].text).toMatch(/lab report/i);
    expect(body.generationConfig).toMatchObject({
      temperature: 0,
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: 'minimal' },
    });
    expect(body.generationConfig.responseSchema.required).toEqual(['patient', 'report', 'tests', 'notes']);
  });

  it('retries when Gemini recovers from a 503', async () => {
    const fetchMock = mockGemini({ status: 503, body: {} }, geminiOk(EXTRACTED));
    await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    await waitForLog(logSpy);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['keeps failing', { status: 500, body: { error: { message: 'boom' } } }, 500, 3],
    ['is rate limited (no retry)', { status: 429, body: { error: { message: 'quota' } } }, 429, 1],
    ['cannot read the file', { status: 400, body: { error: { message: 'bad document' } } }, 400, 1],
  ])('still answers 201 and logs the failure when Gemini %s', async (_case, response, geminiStatus, calls) => {
    const fetchMock = mockGemini(response);
    const res = await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    expect(res.status).toBe(201);

    await waitForLog(errorSpy);
    expect(loggedLine(errorSpy)).toMatchObject({
      message: 'Gemini extraction failed, no JSON saved',
      reportId: res.body.data.id,
      geminiStatus,
    });
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it('logs a failure when the answer was cut off by the output limit', async () => {
    mockGemini(geminiOk(EXTRACTED, 'MAX_TOKENS'));
    await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    await waitForLog(errorSpy);
    expect(loggedLine(errorSpy).cause).toMatch(/MAX_TOKENS/);
  });

  it('returns 400 when no file is sent', async () => {
    const res = await request(app).post(UPLOAD_URL);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_FILE');
  });

  it('returns 415 for a type that is not allowed', async () => {
    const res = await request(app)
      .post(UPLOAD_URL)
      .attach('file', Buffer.from('hello'), { filename: 'note.txt', contentType: 'text/plain' });
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('returns 415 when the content does not match the declared type', async () => {
    const res = await request(app).post(UPLOAD_URL).attach('file', Buffer.from('not a pdf'), PDF_FILE);
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('returns 413 when the file is too large', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(config.maxFileSizeBytes)]);
    const res = await request(app).post(UPLOAD_URL).attach('file', big, PDF_FILE);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('returns 400 when more than one file is sent', async () => {
    const res = await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE).attach('file', PDF, PDF_FILE);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/v1/reports/:id', () => {
  /** Uploads a PDF and returns its report id. */
  const upload = async () => (await request(app).post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;

  it('returns "processing" while Gemini is working, then the JSON when done', async () => {
    let releaseGemini!: () => void;
    const geminiDone = new Promise<void>((resolve) => (releaseGemini = resolve));
    vi.stubGlobal('fetch', vi.fn(async () => {
      await geminiDone;
      const { status, body } = geminiOk(EXTRACTED);
      return new Response(JSON.stringify(body), { status });
    }));
    const id = await upload();

    const pending = await request(app).get(`/api/v1/reports/${id}`);
    expect(pending.status).toBe(200);
    expect(pending.body).toEqual({ success: true, data: { id, status: 'processing' } });

    releaseGemini();
    await waitForLog(logSpy);
    const done = await request(app).get(`/api/v1/reports/${id}`);
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ id, status: 'done', report: { id, data: EXTRACTED } });
  });

  it('returns "failed" when Gemini extraction failed', async () => {
    mockGemini({ status: 400, body: { error: { message: 'bad request' } } });
    const id = await upload();
    await waitForLog(errorSpy);

    const res = await request(app).get(`/api/v1/reports/${id}`);
    expect(res.body).toEqual({ success: true, data: { id, status: 'failed' } });
  });

  it('returns 404 for an unknown report id', async () => {
    const res = await request(app).get('/api/v1/reports/00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 for an id that is not a UUID', async () => {
    const res = await request(app).get('/api/v1/reports/..%2F..%2Fpackage');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('unknown routes', () => {
  it('returns 404 in the standard error shape', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
});
