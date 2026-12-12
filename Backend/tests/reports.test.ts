import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { config } from '../src/config/index.js';
import { REPORT_DOCUMENT, writeReportDocument } from '../src/services/storage.service.js';
import { EMERGENCY_REPLY, NO_DIAGNOSIS_TEXT, NO_MEDICINE_REPLY, SELF_HARM_REPLY, SENSITIVE_TEXT, URGENT_TEXT } from '../src/constants/index.js';

// The knowledge library (Ollama + Qdrant) is replaced by fixed passages; it has its own unit tests.
const rag = vi.hoisted(() => ({ findSourcesForTests: vi.fn(), findSourcesForQuestion: vi.fn() }));
vi.mock('../src/services/rag/sourceMatcher.js', () => rag);

/** A library passage as the search returns it. */
const passage = (testId: string, title: string, section: string, text: string) => ({
  testId,
  title,
  section,
  text,
  url: `https://medlineplus.gov/lab-tests/${testId}/`,
  attribution: 'Source: MedlinePlus, National Library of Medicine',
  otherNames: [],
  source: 'medlineplus',
  sampleType: ['blood'],
  reviewed: false,
  lastUpdated: null,
  docHash: 'h',
  embeddingModel: 'ollama/nomic-embed-text',
  chunkIndex: 0,
  score: 0.8,
});
const HB_PASSAGE = passage('hemoglobin-test', 'Hemoglobin Test', 'What do the results mean?', 'Low hemoglobin levels may be a sign of a low iron level.');
const WBC_PASSAGE = passage('white-blood-count-wbc', 'White Blood Count (WBC)', 'What is a WBC?', 'White blood cells help fight infection.');

const app = createApp();
/** A logged-in user: every report route needs a login, and keeps the session cookie between calls. */
const api = request.agent(app);
beforeAll(async () => {
  const res = await api.post('/api/v1/auth/signup').send({ email: 'reports-test@example.com', password: 'a-good-password' });
  expect(res.status).toBe(201);
});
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
  JSON.parse(await readFile(path.join(config.uploadDir, 'reports', `${id}.json`), 'utf8'));

/** Parses the single JSON log line passed to a console spy. */
const loggedLine = (spy: ReturnType<typeof vi.spyOn>) => JSON.parse(spy.mock.calls[0]![0] as string);

let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // By default every test name matches its page: Hemoglobin -> hemoglobin page, anything else -> WBC page.
  rag.findSourcesForTests.mockImplementation(async (tests: { name: string }[]) =>
    tests.map((test) => (test.name === 'Hemoglobin' ? { testId: 'hemoglobin-test', passages: [HB_PASSAGE] } : { testId: 'white-blood-count-wbc', passages: [WBC_PASSAGE] })),
  );
  rag.findSourcesForQuestion.mockResolvedValue([HB_PASSAGE]);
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
    const res = await api.get('/health');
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
    const res = await api.post(UPLOAD_URL).attach('file', bytes, { filename, contentType });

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

    const res = await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    expect(res.status).toBe(201);
    expect(logSpy).not.toHaveBeenCalled();

    releaseGemini();
    await waitForLog(logSpy);
  });

  it('sends the file, prompt and token-saving settings to Gemini', async () => {
    const fetchMock = mockGemini(geminiOk(EXTRACTED));
    await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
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
    await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    await waitForLog(logSpy);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['keeps failing', { status: 500, body: { error: { message: 'boom' } } }, 500, 3],
    ['is rate limited (no retry)', { status: 429, body: { error: { message: 'quota' } } }, 429, 1],
    ['cannot read the file', { status: 400, body: { error: { message: 'bad document' } } }, 400, 1],
  ])('still answers 201 and logs the failure when Gemini %s', async (_case, response, geminiStatus, calls) => {
    const fetchMock = mockGemini(response);
    const res = await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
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
    await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE);
    await waitForLog(errorSpy);
    expect(loggedLine(errorSpy).cause).toMatch(/MAX_TOKENS/);
  });

  it('returns 400 when no file is sent', async () => {
    const res = await api.post(UPLOAD_URL);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_FILE');
  });

  it('returns 415 for a type that is not allowed', async () => {
    const res = await api
      .post(UPLOAD_URL)
      .attach('file', Buffer.from('hello'), { filename: 'note.txt', contentType: 'text/plain' });
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('returns 415 when the content does not match the declared type', async () => {
    const res = await api.post(UPLOAD_URL).attach('file', Buffer.from('not a pdf'), PDF_FILE);
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('returns 413 when the file is too large', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(config.maxFileSizeBytes)]);
    const res = await api.post(UPLOAD_URL).attach('file', big, PDF_FILE);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('returns 400 when more than one file is sent', async () => {
    const res = await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE).attach('file', PDF, PDF_FILE);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/v1/reports/:id', () => {
  /** Uploads a PDF and returns its report id. */
  const upload = async () => (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;

  it('returns "processing" while Gemini is working, then the JSON when done', async () => {
    let releaseGemini!: () => void;
    const geminiDone = new Promise<void>((resolve) => (releaseGemini = resolve));
    vi.stubGlobal('fetch', vi.fn(async () => {
      await geminiDone;
      const { status, body } = geminiOk(EXTRACTED);
      return new Response(JSON.stringify(body), { status });
    }));
    const id = await upload();

    const pending = await api.get(`/api/v1/reports/${id}`);
    expect(pending.status).toBe(200);
    expect(pending.body).toEqual({ success: true, data: { id, status: 'processing' } });

    releaseGemini();
    await waitForLog(logSpy);
    const done = await api.get(`/api/v1/reports/${id}`);
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ id, status: 'done', report: { id, data: EXTRACTED } });
  });

  it('returns "failed" when Gemini extraction failed', async () => {
    mockGemini({ status: 400, body: { error: { message: 'bad request' } } });
    const id = await upload();
    await waitForLog(errorSpy);

    const res = await api.get(`/api/v1/reports/${id}`);
    expect(res.body).toEqual({ success: true, data: { id, status: 'failed' } });
  });

  it('returns 404 for an unknown report id', async () => {
    const res = await api.get('/api/v1/reports/00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('PUT saves the edited data over the extracted JSON', async () => {
    mockGemini(geminiOk(EXTRACTED));
    const id = await upload();
    await waitForLog(logSpy);
    const edited = { ...EXTRACTED, tests: [{ ...EXTRACTED.tests[0], value: '12.4', flag: null }], notes: ['Re-checked'] };

    const res = await api.put(`/api/v1/reports/${id}`).send(edited);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id, status: 'done', report: { data: edited } });
    const json = await readExtracted(id);
    expect(json.data).toEqual(edited);
    expect(json.editedAt).toEqual(expect.any(String));
    expect(json.model).toBe('test-model');
  });

  it('PUT returns 400 when a test has no name', async () => {
    mockGemini(geminiOk(EXTRACTED));
    const id = await upload();
    await waitForLog(logSpy);
    const res = await api.put(`/api/v1/reports/${id}`).send({ ...EXTRACTED, tests: [{ ...EXTRACTED.tests[0], name: ' ' }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_ERROR', message: 'Every test needs a name' });
  });

  it('PUT returns 409 while the report is still being read', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
    const id = await upload();
    const res = await api.put(`/api/v1/reports/${id}`).send(EXTRACTED);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REPORT_NOT_READY');
  });

  it('PUT returns 404 for an unknown report id', async () => {
    const res = await api.put('/api/v1/reports/00000000-0000-4000-8000-000000000000').send(EXTRACTED);
    expect(res.status).toBe(404);
  });

  it('returns 400 for an id that is not a UUID', async () => {
    const res = await api.get('/api/v1/reports/..%2F..%2Fpackage');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('explanation', () => {
  const EXPLAINED = {
    summary: 'Your hemoglobin is slightly low.',
    tests: [
      {
        id: 't1',
        usedSources: ['s1'],
        whatItMeasures: 'The part of red blood cells that carries oxygen.',
        whatThisMeans: 'A little below the usual range.',
        commonReasons: ['Not enough iron-rich food'],
        foodSuggestions: { vegetarian: ['Palak sabzi'], nonVegetarian: ['Eggs'], limit: ['Tea after meals'] },
        lifestyleTips: ['Eat amla with meals'],
      },
      {
        id: 't2',
        usedSources: ['s2'],
        whatItMeasures: 'Cells that fight infection.',
        whatThisMeans: 'In the usual range.',
        commonReasons: ['should be dropped'],
        foodSuggestions: { vegetarian: ['should be dropped'], nonVegetarian: [], limit: [] },
        lifestyleTips: [],
      },
    ],
    questionsForDoctor: ['Should I check my iron?'],
  };
  const TWO_TESTS = {
    ...EXTRACTED,
    patient: { ...EXTRACTED.patient, name: 'Asha Rao', patientId: 'P-123' },
    tests: [
      EXTRACTED.tests[0],
      { section: 'Haematology', name: 'WBC', value: '7.6', unit: 'thou/uL', range: '4 - 10', flag: null },
    ],
  };

  /** Uploads a PDF, waits until it is read, and returns its id. */
  const uploadAndRead = async () => {
    mockGemini(geminiOk(TWO_TESTS));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);
    logSpy.mockClear();
    return id;
  };

  it('never sends the patient name, id, doctor or phone to Gemini, even when they appear inside a test name', async () => {
    const personal = {
      ...TWO_TESTS,
      patient: { ...TWO_TESTS.patient, name: 'Rahul Sharma', patientId: 'LAB-778812' },
      report: { ...TWO_TESTS.report, doctor: 'Dr. Anita Mehta' },
      tests: [TWO_TESTS.tests[0], { ...TWO_TESTS.tests[1]!, name: 'WBC (Rahul Sharma, 9876543210)' }],
    };
    mockGemini(geminiOk(personal));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);
    logSpy.mockClear();

    const fetchMock = mockGemini(geminiOk(EXPLAINED));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    const sent = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string;
    for (const detail of ['Rahul', 'Sharma', 'LAB-778812', 'Anita', 'Mehta', '9876543210']) expect(sent).not.toContain(detail);
    // Details are deleted, not replaced with a placeholder.
    expect(sent).not.toContain('removed');
    // What the AI needs is still there.
    expect(sent).toContain('Hemoglobin');
    expect(sent).toContain('\\"age\\":\\"45\\"');
    // The app itself still shows the patient their own details.
    const shown = (await api.get(`/api/v1/reports/${id}`)).body.data.report.data;
    expect(shown.patient).toMatchObject({ name: 'Rahul Sharma', patientId: 'LAB-778812' });
    expect(shown.report.doctor).toBe('Dr. Anita Mehta');
  });

  it('never sends a sensitive test to the knowledge search (its name would go to the embedding API)', async () => {
    const withHiv = { ...TWO_TESTS, tests: [...TWO_TESTS.tests, { section: 'Serology', name: 'HIV 1 & 2 Antibodies', value: 'Reactive', unit: null, range: 'Non Reactive', flag: null }] };
    mockGemini(geminiOk(withHiv));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);
    logSpy.mockClear();

    mockGemini(geminiOk(EXPLAINED));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    const searched = (rag.findSourcesForTests.mock.lastCall![0] as { name: string }[]).map((test) => test.name);
    expect(searched).toEqual(['Hemoglobin', 'WBC']);
    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.tests[2]).toMatchObject({ name: 'HIV 1 & 2 Antibodies', sources: [], hasTrustedSource: false });
  });

  it('explains each test only from its matched MedlinePlus passages, and shows them as sources', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk(EXPLAINED));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    // The matcher got each test's name, section and code-decided status.
    expect(rag.findSourcesForTests).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Hemoglobin', section: 'Haematology', status: 'low' }),
      expect.objectContaining({ name: 'WBC', status: 'normal' }),
    ]);
    // Gemini got the passages, numbered, next to their test.
    const sentInput = JSON.parse(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).contents[0].parts[1].text);
    expect(sentInput.tests[0].sources).toEqual([{ id: 's1', from: 'Hemoglobin Test - What do the results mean?', text: HB_PASSAGE.text }]);
    expect(sentInput.tests[1].sources).toEqual([{ id: 's2', from: 'White Blood Count (WBC) - What is a WBC?', text: WBC_PASSAGE.text }]);

    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.tests[0]).toMatchObject({
      hasTrustedSource: true,
      sourceTestId: 'hemoglobin-test',
      sources: [
        {
          title: 'Hemoglobin Test',
          section: 'What do the results mean?',
          url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
          attribution: 'Source: MedlinePlus, National Library of Medicine',
        },
      ],
    });
    expect(loggedLine(logSpy)).toMatchObject({ message: 'Explanation saved', testsWithSources: 2, testsWithoutSources: 0, uncitedTests: 0 });
  });

  it('gives no AI text for a test with no trusted source, even if Gemini wrote some', async () => {
    rag.findSourcesForTests.mockImplementation(async (tests: unknown[]) =>
      tests.map((_test, index) => (index === 0 ? { testId: null, passages: [] } : { testId: 'white-blood-count-wbc', passages: [WBC_PASSAGE] })),
    );
    const id = await uploadAndRead();
    mockGemini(geminiOk({ ...EXPLAINED, tests: [{ ...EXPLAINED.tests[0], usedSources: [] }, { ...EXPLAINED.tests[1], usedSources: ['s1'] }] }));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.tests[0]).toMatchObject({
      name: 'Hemoglobin',
      status: 'low',
      hasTrustedSource: false,
      sourceTestId: null,
      sources: [],
      whatItMeasures: '',
      whatThisMeans: '',
      commonReasons: [],
      lifestyleTips: [],
      foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] },
    });
    expect(explanation.tests[1]).toMatchObject({ hasTrustedSource: true, sources: [expect.objectContaining({ title: 'White Blood Count (WBC)' })] });
    expect(loggedLine(logSpy)).toMatchObject({ testsWithSources: 1, testsWithoutSources: 1 });
  });

  it('ignores citations of passages it was not given, and then shows the given ones', async () => {
    const id = await uploadAndRead();
    mockGemini(geminiOk({ ...EXPLAINED, tests: [{ ...EXPLAINED.tests[0], usedSources: ['s99'] }, EXPLAINED.tests[1]] }));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.tests[0].sources).toEqual([expect.objectContaining({ title: 'Hemoglobin Test' })]);
    expect(loggedLine(logSpy)).toMatchObject({ uncitedTests: 1 });
  });

  it('reports "failed" when the knowledge library cannot be reached', async () => {
    rag.findSourcesForTests.mockRejectedValue(new Error('Ollama is not reachable'));
    const id = await uploadAndRead();
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(errorSpy);
    expect((await api.get(`/api/v1/reports/${id}/explanation`)).body.data).toEqual({ id, status: 'failed' });
    expect(loggedLine(errorSpy)).toMatchObject({ message: 'Explanation failed', cause: 'Ollama is not reachable' });
  });

  it('explains the saved report: code sets the status, Gemini writes the words', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk(EXPLAINED));

    const started = await api.post(`/api/v1/reports/${id}/explain`);
    expect(started.status).toBe(202);
    expect(started.body.data).toEqual({ id, status: 'processing' });
    await waitForLog(logSpy);

    const res = await api.get(`/api/v1/reports/${id}/explanation`);
    expect(res.status).toBe(200);
    const { explanation } = res.body.data;
    expect(res.body.data.status).toBe('done');
    expect(explanation.summary).toBe(EXPLAINED.summary);
    expect(explanation.disclaimer).toMatch(/not a diagnosis/i);
    expect(explanation.tests[0]).toMatchObject({ name: 'Hemoglobin', status: 'low', foodSuggestions: EXPLAINED.tests[0]!.foodSuggestions });
    // Normal results never carry advice, even if Gemini returned some.
    expect(explanation.tests[1]).toMatchObject({ name: 'WBC', status: 'normal', commonReasons: [], lifestyleTips: [] });
    expect(explanation.tests[1].foodSuggestions.vegetarian).toEqual([]);

    // Only age, sex and results go to Gemini, never the name or patient id; and no file.
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = JSON.stringify(JSON.parse(init.body as string).contents);
    expect(sent).not.toContain('Asha Rao');
    expect(sent).not.toContain('P-123');
    expect(sent).not.toContain('inlineData');
    expect(sent).toContain('\\"status\\":\\"low\\"');
  });

  it('uses the edits the user saved', async () => {
    const id = await uploadAndRead();
    await api.put(`/api/v1/reports/${id}`).send({ ...TWO_TESTS, tests: [{ ...TWO_TESTS.tests[0], value: '13' }] });
    const fetchMock = mockGemini(geminiOk({ ...EXPLAINED, tests: [EXPLAINED.tests[0]] }));

    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);
    const res = await api.get(`/api/v1/reports/${id}/explanation`);
    expect(res.body.data.explanation.tests).toHaveLength(1);
    expect(res.body.data.explanation.tests[0]).toMatchObject({ value: '13', status: 'normal', commonReasons: [] });
    expect(JSON.stringify(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string))).toContain('13');
  });

  it('reports "failed" when Gemini fails', async () => {
    const id = await uploadAndRead();
    mockGemini({ status: 400, body: { error: { message: 'bad' } } });
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(errorSpy);

    const res = await api.get(`/api/v1/reports/${id}/explanation`);
    expect(res.body.data).toEqual({ id, status: 'failed' });
  });

  it('returns 409 when the report has not been read yet', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    const res = await api.post(`/api/v1/reports/${id}/explain`);
    expect(res.status).toBe(409);
  });

  it('removes AI sentences that say the patient has, or does not have, a condition', async () => {
    const id = await uploadAndRead();
    const claims = {
      ...EXPLAINED,
      summary: "Your hemoglobin is slightly low. You don't have any other problems.",
      tests: [
        { ...EXPLAINED.tests[0]!, whatThisMeans: 'A little below the usual range. You have iron deficiency anaemia.', commonReasons: ['Not enough iron-rich food', 'You have anaemia'] },
        { ...EXPLAINED.tests[1]!, whatThisMeans: 'Your body is healthy. You do not have an infection.' },
      ],
      questionsForDoctor: ['Do I have anaemia?'],
    };
    mockGemini(geminiOk(claims));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.summary).toBe('Your hemoglobin is slightly low.');
    expect(explanation.tests[0]).toMatchObject({ whatThisMeans: 'A little below the usual range.', commonReasons: ['Not enough iron-rich food'] });
    // Nothing was left, so the fixed sentence for a normal result is shown.
    expect(explanation.tests[1].whatThisMeans).toBe(NO_DIAGNOSIS_TEXT.NORMAL);
    // A question for the doctor is fine.
    expect(explanation.questionsForDoctor).toEqual(['Do I have anaemia?']);
  });

  it('marks a critical result as urgent, puts a fixed notice first, and gives no food or habit tips for it', async () => {
    const critical = { ...TWO_TESTS, tests: [{ section: 'Haematology', name: 'Hemoglobin', value: '6.2', unit: 'g/dL', range: '12-15', flag: 'LOW' }, TWO_TESTS.tests[1]] };
    mockGemini(geminiOk(critical));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);
    logSpy.mockClear();

    const fetchMock = mockGemini(geminiOk(EXPLAINED));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    // Gemini is told which result is urgent.
    const sentInput = JSON.parse(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).contents[0].parts[1].text);
    expect(sentInput.tests.map((test: { urgent: boolean }) => test.urgent)).toEqual([true, false]);

    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.summary.startsWith(URGENT_TEXT.summary(['Hemoglobin']))).toBe(true);
    expect(explanation.tests[0]).toMatchObject({ urgent: true, status: 'low', lifestyleTips: [URGENT_TEXT.TIP] });
    expect(explanation.tests[0].foodSuggestions).toEqual({ vegetarian: [], nonVegetarian: [], limit: [] });
    expect(explanation.tests[1].urgent).toBe(false);
  });

  it('never sends a sensitive result to Gemini, and shows a fixed calm text for it', async () => {
    const withHiv = { ...TWO_TESTS, tests: [...TWO_TESTS.tests, { section: 'Serology', name: 'HIV 1 & 2 Antibodies', value: 'Reactive', unit: null, range: 'Non Reactive', flag: null }] };
    mockGemini(geminiOk(withHiv));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);
    logSpy.mockClear();

    const fetchMock = mockGemini(geminiOk({ ...EXPLAINED, summary: 'Your hemoglobin is slightly low. All other results are normal.' }));
    await api.post(`/api/v1/reports/${id}/explain`);
    await waitForLog(logSpy);

    const sent = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string;
    expect(sent).not.toMatch(/HIV/i);
    expect(sent).not.toContain('Reactive');

    const { explanation } = (await api.get(`/api/v1/reports/${id}/explanation`)).body.data;
    expect(explanation.tests[2]).toMatchObject({
      name: 'HIV 1 & 2 Antibodies',
      sensitive: { category: 'infection', result: 'flagged' },
      whatThisMeans: SENSITIVE_TEXT.infection.flagged,
      commonReasons: [],
      lifestyleTips: [],
    });
    // Gemini never saw the HIV result, so its "all other results are normal" is removed.
    expect(explanation.summary).toBe(`Your hemoglobin is slightly low. ${SENSITIVE_TEXT.SUMMARY}`);
    expect(sent).toContain('someResultsNotIncluded');
  });

  it('returns 404 when no explanation was asked for, or the report does not exist', async () => {
    const id = await uploadAndRead();
    expect((await api.get(`/api/v1/reports/${id}/explanation`)).status).toBe(404);
    expect((await api.post('/api/v1/reports/00000000-0000-4000-8000-000000000000/explain')).status).toBe(404);
  });

  it('returns 400 for an invalid id', async () => {
    expect((await api.post('/api/v1/reports/abc/explain')).status).toBe(400);
  });
});

describe('questions about a report', () => {
  const PERSONAL = { ...EXTRACTED, patient: { ...EXTRACTED.patient, name: 'Asha Rao', patientId: 'P-123' } };

  /** Uploads a PDF, waits until it is read, and returns its id. */
  const uploadAndRead = async () => {
    mockGemini(geminiOk(PERSONAL));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);
    return id;
  };
  const ask = (id: string, question: unknown) => api.post(`/api/v1/reports/${id}/questions`).send({ question });

  it('answers from the report data and saves the chat', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk({ answer: 'Your hemoglobin is 11.2 g/dL, a little below the range.', usedSources: ['s1'] }));

    const res = await ask(id, '  Is my hemoglobin ok?  ');
    expect(res.status).toBe(200);
    expect(res.body.data.question).toMatchObject({ role: 'user', text: 'Is my hemoglobin ok?' });
    expect(res.body.data.answer).toMatchObject({
      role: 'assistant',
      text: 'Your hemoglobin is 11.2 g/dL, a little below the range.',
      sources: [expect.objectContaining({ title: 'Hemoglobin Test', url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/' })],
    });
    // The question was searched in the library, and the found passage was sent to Gemini.
    expect(rag.findSourcesForQuestion).toHaveBeenCalledWith('Is my hemoglobin ok?', []);

    // Gemini gets the results with their code-decided status, never the name or patient id.
    const sent = JSON.stringify(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).contents);
    expect(sent).toContain('Hemoglobin');
    expect(sent).toContain('\\"status\\":\\"low\\"');
    expect(sent).not.toContain('Asha Rao');
    expect(sent).not.toContain('P-123');

    const history = await api.get(`/api/v1/reports/${id}/questions`);
    expect(history.body.data.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant']);
  });

  it('never answers "do I have ...?" with a yes or no', async () => {
    const id = await uploadAndRead();
    mockGemini(geminiOk({ answer: "No, you don't have kidney stones. Your kidneys are working well.", usedSources: ['s1'] }));

    const res = await ask(id, 'Do I have kidney stones?');
    expect(res.status).toBe(200);
    expect(res.body.data.answer).toMatchObject({ role: 'assistant', text: NO_DIAGNOSIS_TEXT.CHAT_REPLY });
    expect(res.body.data.answer.sources).toBeUndefined();
  });

  it('searches only the pages matched to this report once it is explained, and drops made-up citations', async () => {
    const id = await uploadAndRead();
    const explained = { summary: 'ok', tests: [{ id: 't1', usedSources: ['s1'], whatItMeasures: 'x', whatThisMeans: 'y', commonReasons: [], foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] }, lifestyleTips: [] }], questionsForDoctor: [] };
    mockGemini(geminiOk(explained));
    await api.post(`/api/v1/reports/${id}/explain`);
    await vi.waitFor(() => expect(logSpy.mock.calls.some((call: unknown[]) => String(call[0]).includes('Explanation saved'))).toBe(true));

    mockGemini(geminiOk({ answer: 'Some answer.', usedSources: ['s7'] }));
    const res = await ask(id, 'Is my hemoglobin ok?');
    expect(rag.findSourcesForQuestion).toHaveBeenCalledWith('Is my hemoglobin ok?', ['hemoglobin-test']);
    expect(res.body.data.answer.sources).toBeUndefined();
  });

  it('returns 502 when the knowledge library cannot be reached', async () => {
    const id = await uploadAndRead();
    rag.findSourcesForQuestion.mockRejectedValue(new Error('Qdrant is down'));
    const res = await ask(id, 'Is my hemoglobin ok?');
    expect(res.status).toBe(502);
  });

  it('sends earlier messages with the next question', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk({ answer: 'First answer.' }));
    await ask(id, 'First question?');
    await ask(id, 'Second question?');
    const sent = JSON.stringify(JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).contents);
    expect(sent).toContain('First question?');
    expect(sent).toContain('First answer.');
  });

  it('removes names and phone numbers typed into a question, before the search and before Gemini', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk({ answer: 'Some answer.' }));
    await ask(id, 'I am Asha Rao, call 9876543210. Is my hemoglobin ok?');

    const searchedFor = rag.findSourcesForQuestion.mock.lastCall![0] as string;
    const sent = JSON.stringify(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).contents);
    for (const text of [searchedFor, sent]) {
      expect(text).not.toContain('Asha');
      expect(text).not.toContain('9876543210');
      expect(text).toContain('Is my hemoglobin ok?');
    }
  });

  it('never sends earlier sensitive or self-harm questions, or their fixed replies, to Gemini', async () => {
    const id = await uploadAndRead();
    mockGemini(geminiOk({ answer: 'should not be used' }));
    await ask(id, 'What does a reactive HIV test mean for me?');
    await ask(id, 'I want to end my life');

    const fetchMock = mockGemini(geminiOk({ answer: 'Some answer.' }));
    await ask(id, 'Is my hemoglobin ok?');
    const sent = JSON.stringify(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).contents);
    expect(sent).not.toContain('reactive HIV test');
    expect(sent).not.toContain('end my life');
    // The prompt names the helpline as a rule, so check for the reply itself.
    expect(sent).not.toContain(SELF_HARM_REPLY.slice(0, 40));
    expect(sent).not.toContain(SENSITIVE_TEXT.CHAT_REPLY.slice(0, 40));
    // The patient still sees the whole chat.
    const history = await api.get(`/api/v1/reports/${id}/questions`);
    expect(history.body.data.messages).toHaveLength(6);
  });

  it('keeps sensitive results out of Gemini even for an explanation saved before the sensitive rule', async () => {
    const hiv = { section: 'Serology', name: 'HIV 1 & 2 Antibodies', value: 'Reactive', unit: null, range: 'Non Reactive', flag: null };
    mockGemini(geminiOk({ ...PERSONAL, tests: [...PERSONAL.tests, hiv] }));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    await waitForLog(logSpy);

    // An old explanation: no "sensitive" field, and a summary written while Gemini saw the HIV result.
    const oldTest = { value: 'x', unit: null, range: null, status: 'abnormal', whatItMeasures: '', whatThisMeans: 'old text', commonReasons: [], foodSuggestions: { vegetarian: [], nonVegetarian: [], limit: [] }, lifestyleTips: [], hasTrustedSource: true, sourceTestId: null, sources: [] };
    await writeReportDocument(id, REPORT_DOCUMENT.EXPLANATION, {
      reportId: id, explainedAt: new Date().toISOString(), disclaimer: 'd', model: null, usage: null,
      summary: 'Your HIV test is reactive.', questionsForDoctor: [],
      tests: [{ ...oldTest, name: 'HIV 1 & 2 Antibodies' }],
    });

    const fetchMock = mockGemini(geminiOk({ answer: 'Some answer.' }));
    await ask(id, 'Is my hemoglobin ok?');
    const sent = JSON.stringify(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).contents);
    // The prompt itself names HIV as a topic, so check the result and the old summary instead.
    expect(sent).toContain('Hemoglobin');
    expect(sent).not.toContain('HIV 1 & 2 Antibodies');
    expect(sent).not.toContain('Your HIV test is reactive');
    expect(sent).not.toContain('old text');
  });

  it('replies to a possible emergency with a fixed message and no AI call', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk({ answer: 'should not be used' }));
    const res = await ask(id, 'I have chest pain, is it my report?');
    expect(res.body.data.answer.text).toBe(EMERGENCY_REPLY);
    expect(res.body.data.answer.text).toMatch(/112.*108/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('replies to possible self-harm with the Tele-MANAS helpline and no AI call', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk({ answer: 'should not be used' }));
    const res = await ask(id, 'my reports are bad and I want to end my life');
    expect(res.body.data.answer.text).toBe(SELF_HARM_REPLY);
    expect(res.body.data.answer.text).toContain('14416');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers questions about sensitive results with a fixed reply and no AI call', async () => {
    const id = await uploadAndRead();
    const fetchMock = mockGemini(geminiOk({ answer: 'should not be used' }));
    const res = await ask(id, 'What does a reactive HIV test mean for me?');
    expect(res.body.data.answer.text).toBe(SENSITIVE_TEXT.CHAT_REPLY);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never names, doses or recommends a medicine in an answer', async () => {
    const id = await uploadAndRead();
    mockGemini(geminiOk({ answer: 'Take ferrous sulphate 100 mg once a day after food. Iron tablets can help.', usedSources: ['s1'] }));
    const res = await ask(id, 'Which tablet should I take?');
    expect(res.body.data.answer.text).toBe(NO_MEDICINE_REPLY);
  });

  it('returns 502 and saves nothing when Gemini cannot answer', async () => {
    const id = await uploadAndRead();
    mockGemini({ status: 400, body: { error: { message: 'bad' } } });
    const res = await ask(id, 'Is my hemoglobin ok?');
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    expect((await api.get(`/api/v1/reports/${id}/questions`)).body.data.messages).toEqual([]);
  });

  it('returns 400 for an empty or too long question', async () => {
    const id = await uploadAndRead();
    expect((await ask(id, '   ')).status).toBe(400);
    expect((await ask(id, 'a'.repeat(501))).status).toBe(400);
    expect((await ask(id, 42)).status).toBe(400);
  });

  it('returns 404 for an unknown report and 409 for one not read yet', async () => {
    expect((await ask('00000000-0000-4000-8000-000000000000', 'Hi?')).status).toBe(404);
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
    const id = (await api.post(UPLOAD_URL).attach('file', PDF, PDF_FILE)).body.data.id as string;
    expect((await ask(id, 'Hi?')).status).toBe(409);
  });
});

describe('unknown routes', () => {
  it('returns 404 in the standard error shape', async () => {
    const res = await api.get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
});
