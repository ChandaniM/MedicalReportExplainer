import { rm } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Own folder, set before the app (and its frozen config) is imported, so other test files never clash.
const UPLOAD_DIR = 'tmp-test-uploads-jobs';
process.env.UPLOAD_DIR = UPLOAD_DIR;
process.env.JOB_STALE_AFTER_MS = '60000';

const rag = vi.hoisted(() => ({ findSourcesForTests: vi.fn(), findSourcesForQuestion: vi.fn() }));
vi.mock('../src/services/rag/sourceMatcher.js', () => rag);

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const EXTRACTED = {
  patient: { name: null, age: '45', sex: 'F', patientId: null },
  report: { lab: 'City Lab', reportType: 'CBC', collectedOn: null, reportedOn: null, doctor: null },
  tests: [{ section: null, name: 'Hemoglobin', value: '13', unit: 'g/dL', range: '12-15', flag: null }],
  notes: [],
};

/**
 * Makes `fetch` (used for Gemini) return the given data as a successful answer.
 * @param data - What Gemini "returned"
 */
function mockGeminiOk(data: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] }, finishReason: 'STOP' }] }), { status: 200 })),
  );
}

let app: import('express').Express;
/** The logged-in user's session cookie; it works on every app instance, since the token is signed, not stored. */
let sessionCookie: string;

/**
 * A request as the logged-in user.
 * @param target - The app (instance) to call
 */
const as = (target: import('express').Express) => request.agent(target).set('Cookie', sessionCookie);

beforeAll(async () => {
  app = (await import('../src/app.js')).createApp();
  const res = await request(app).post('/api/v1/auth/signup').send({ email: 'jobs-test@example.com', password: 'a-good-password' });
  sessionCookie = (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
});

beforeEach(() => {
  rag.findSourcesForTests.mockResolvedValue([{ testId: null, passages: [] }]);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await rm(UPLOAD_DIR, { recursive: true, force: true });
});

/** Uploads a PNG report and returns its id. */
async function upload(): Promise<string> {
  const res = await as(app).post('/api/v1/reports/upload').attach('file', PNG, { filename: 'scan.png', contentType: 'image/png' });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

describe('job status is stored, not kept in memory', () => {
  it('a restarted server still sees a finished extraction and explanation', async () => {
    mockGeminiOk(EXTRACTED);
    const id = await upload();
    await vi.waitFor(async () => expect((await as(app).get(`/api/v1/reports/${id}`)).body.data.status).toBe('done'));

    mockGeminiOk({ summary: 'Your hemoglobin is in range.', tests: [], questionsForDoctor: [] });
    expect((await as(app).post(`/api/v1/reports/${id}/explain`)).status).toBe(202);
    await vi.waitFor(async () => expect((await as(app).get(`/api/v1/reports/${id}/explanation`)).body.data.status).toBe('done'));

    // A fresh app instance (like a restarted server) reads the stored status.
    vi.resetModules();
    const restarted = (await import('../src/app.js')).createApp();
    expect((await as(restarted).get(`/api/v1/reports/${id}`)).body.data).toMatchObject({ id, status: 'done', report: { data: EXTRACTED } });
    expect((await as(restarted).get(`/api/v1/reports/${id}/explanation`)).body.data).toMatchObject({ id, status: 'done' });
  });

  it('reports a job stuck in "processing" longer than JOB_STALE_AFTER_MS as "failed", so it can be retried', async () => {
    // Gemini never answers: the extraction stays "processing".
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)));
    const id = await upload();
    expect((await as(app).get(`/api/v1/reports/${id}`)).body.data.status).toBe('processing');

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    expect((await as(app).get(`/api/v1/reports/${id}`)).body.data).toEqual({ id, status: 'failed' });
  });
});
