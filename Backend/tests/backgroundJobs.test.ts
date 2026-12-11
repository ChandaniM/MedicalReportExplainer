import { rm } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Deployed mode: background work goes to an async run of this Lambda, and job status lives in storage.
// Set before the app (and its frozen config) is imported. Own folder so other test files never clash.
const UPLOAD_DIR = 'tmp-test-uploads-jobs';
process.env.UPLOAD_DIR = UPLOAD_DIR;
process.env.BACKGROUND_JOBS = 'lambda';
process.env.AWS_LAMBDA_FUNCTION_NAME = 'medical-report-explainer-api';
process.env.JOB_STALE_AFTER_MS = '60000';

const lambda = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('@aws-sdk/client-lambda', () => ({
  LambdaClient: vi.fn(function LambdaClient() {
    return { send: lambda.send };
  }),
  InvokeCommand: vi.fn(function InvokeCommand(input: unknown) {
    return { input };
  }),
  InvocationType: { Event: 'Event' },
}));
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
 * @param data - What Gemini "extracted"
 */
function mockGeminiOk(data: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] }, finishReason: 'STOP' }] }), { status: 200 })),
  );
}

/** The job events sent with InvokeCommand so far. */
const sentJobs = () => lambda.send.mock.calls.map(([command]) => JSON.parse(Buffer.from(command.input.Payload).toString('utf8')));

let app: import('express').Express;
let handler: (event: unknown, context: unknown) => Promise<unknown>;

beforeAll(async () => {
  app = (await import('../src/app.js')).createApp();
  handler = (await import('../src/lambda.js')).handler;
});

beforeEach(() => {
  lambda.send.mockReset().mockResolvedValue({ StatusCode: 202 });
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
  const res = await request(app).post('/api/v1/reports/upload').attach('file', PNG, { filename: 'scan.png', contentType: 'image/png' });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

describe('background jobs on Lambda', () => {
  it('sends the extraction to an async run of the same function instead of running it in the request', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const id = await upload();

    expect(fetchSpy).not.toHaveBeenCalled();
    const [command] = lambda.send.mock.calls[0]!;
    expect(command.input).toMatchObject({ FunctionName: 'medical-report-explainer-api', InvocationType: 'Event' });
    expect(sentJobs()[0]).toMatchObject({ source: 'medical-report-explainer.background-job', job: { type: 'extract', report: { id } } });
    expect((await request(app).get(`/api/v1/reports/${id}`)).body.data).toEqual({ id, status: 'processing' });
  });

  it('runs the job when the async run arrives, and any instance then sees "done"', async () => {
    const id = await upload();
    mockGeminiOk(EXTRACTED);

    await handler(sentJobs()[0], {});

    // A fresh app instance (like another Lambda instance, or a restarted server) reads the stored status.
    vi.resetModules();
    const otherInstance = (await import('../src/app.js')).createApp();
    const res = await request(otherInstance).get(`/api/v1/reports/${id}`);
    expect(res.body.data).toMatchObject({ id, status: 'done', report: { data: EXTRACTED } });
  });

  it('runs the explanation as a background job too, and reports "processing" until it is written', async () => {
    const id = await upload();
    mockGeminiOk(EXTRACTED);
    await handler(sentJobs()[0], {});

    const started = await request(app).post(`/api/v1/reports/${id}/explain`);
    expect(started.status).toBe(202);
    expect(sentJobs()[1]).toMatchObject({ job: { type: 'explain', reportId: id } });
    expect((await request(app).get(`/api/v1/reports/${id}/explanation`)).body.data).toEqual({ id, status: 'processing' });

    // Asking again while it runs does not start a second job.
    await request(app).post(`/api/v1/reports/${id}/explain`);
    expect(lambda.send).toHaveBeenCalledTimes(2);

    mockGeminiOk({ summary: 'Your hemoglobin is in range.', tests: [], questionsForDoctor: [] });
    await handler(sentJobs()[1], {});
    expect((await request(app).get(`/api/v1/reports/${id}/explanation`)).body.data).toMatchObject({ id, status: 'done' });
  });

  it('marks the report "failed" when AWS refuses to start the job', async () => {
    lambda.send.mockRejectedValue(new Error('AccessDenied'));
    const id = await upload();
    expect((await request(app).get(`/api/v1/reports/${id}`)).body.data).toEqual({ id, status: 'failed' });
  });

  it('reports a job stuck in "processing" longer than JOB_STALE_AFTER_MS as "failed", so it can be retried', async () => {
    const id = await upload();
    expect((await request(app).get(`/api/v1/reports/${id}`)).body.data.status).toBe('processing');

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    expect((await request(app).get(`/api/v1/reports/${id}`)).body.data).toEqual({ id, status: 'failed' });
  });
});
