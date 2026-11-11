import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  api,
  createTestContext,
  multipartFile,
  PDF_BYTES,
  PNG_BYTES,
  resetDatabase,
  seedParsedTests,
  signUp,
  type TestContext,
} from '../helpers.js';

let ctx: TestContext;
let auth: { authorization: string };
let userId: string;

beforeAll(async () => {
  ctx = await createTestContext({ UPLOADS_PER_HOUR: '3', MAX_UPLOAD_MB: '1' });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});
beforeEach(async () => {
  await resetDatabase(ctx.db);
  ctx.storage.files.clear();
  ({ auth, userId } = await signUp(ctx.app));
});

/**
 * Uploads a file as the current user.
 * @param bytes - File contents
 * @param headers - Auth header to use
 * @returns The response
 */
async function upload(bytes: Buffer = PDF_BYTES, headers = auth) {
  const body = multipartFile(bytes);
  return ctx.app.inject({ method: 'POST', url: api('/reports'), headers: { ...headers, ...body.headers }, payload: body.payload });
}

/**
 * Uploads a PDF and returns the new report id.
 * @returns The report id
 */
async function uploadReportId(): Promise<string> {
  return (await upload()).json().data.id as string;
}

describe('POST /reports', () => {
  it('stores the file under the user, creates the report and a parse job in one go', async () => {
    const res = await upload();
    expect(res.statusCode).toBe(201);
    const { id, status } = res.json().data;
    expect(status).toBe('parsing');

    expect([...ctx.storage.files.keys()]).toEqual([`reports/${userId}/${id}.pdf`]);
    const job = await ctx.db.query('SELECT type, status, attempts, max_attempts FROM jobs WHERE report_id = $1', [id]);
    expect(job.rows).toEqual([{ type: 'parse', status: 'pending', attempts: 0, max_attempts: 3 }]);
  });

  it('detects the type from the bytes, not the name', async () => {
    const png = multipartFile(PNG_BYTES, 'report.pdf', 'application/pdf');
    const res = await ctx.app.inject({ method: 'POST', url: api('/reports'), headers: { ...auth, ...png.headers }, payload: png.payload });
    expect(res.statusCode).toBe(201);
    const { rows } = await ctx.db.query('SELECT file_mime, file_key FROM reports');
    expect(rows[0].file_mime).toBe('image/png');
    expect(rows[0].file_key).toMatch(/\.png$/);
  });

  it('rejects unsupported content even when it claims to be a PDF', async () => {
    const res = await upload(Buffer.from('just some text pretending to be a pdf'));
    expect(res.statusCode).toBe(415);
    expect(res.json().error.code).toBe('UNSUPPORTED_FILE');
    expect(ctx.storage.files.size).toBe(0);
  });

  it('rejects files over the size limit', async () => {
    const res = await upload(Buffer.concat([PDF_BYTES, Buffer.alloc(1024 * 1024 + 1)]));
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe('FILE_TOO_LARGE');
    expect(ctx.storage.files.size).toBe(0);
  });

  it('requires a file and a login', async () => {
    const empty = await ctx.app.inject({
      method: 'POST',
      url: api('/reports'),
      headers: { ...auth, 'content-type': 'multipart/form-data; boundary=x' },
      payload: '--x--\r\n',
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe('FILE_REQUIRED');
    expect((await upload(PDF_BYTES, { authorization: '' })).statusCode).toBe(401);
  });

  it('limits uploads per user per hour', async () => {
    for (let i = 0; i < 3; i += 1) expect((await upload()).statusCode).toBe(201);
    const blocked = await upload();
    expect(blocked.statusCode).toBe(429);
    // A different user has their own allowance.
    const other = await signUp(ctx.app);
    expect((await upload(PDF_BYTES, other.auth)).statusCode).toBe(201);
  });

  it('removes the stored file if the database write fails', async () => {
    await ctx.db.query('ALTER TABLE jobs RENAME TO jobs_hidden');
    try {
      const res = await upload();
      expect(res.statusCode).toBe(500);
      expect(res.json().error.message).not.toMatch(/jobs|relation|sql/i);
      expect(ctx.storage.files.size).toBe(0);
      expect((await ctx.db.query('SELECT 1 FROM reports')).rowCount).toBe(0);
    } finally {
      await ctx.db.query('ALTER TABLE jobs_hidden RENAME TO jobs');
    }
  });
});

describe('reading reports', () => {
  it('lists reports newest first with a flagged count', async () => {
    const first = await uploadReportId();
    const second = await uploadReportId();
    await seedParsedTests(ctx.db, first, [
      { name: 'Hemoglobin', value: '9', flag: 'low' },
      { name: 'Glucose', value: '90', flag: 'normal' },
      { name: 'Potassium', value: '2.1', flag: 'critical_low' },
    ]);

    const res = await ctx.app.inject({ method: 'GET', url: api('/reports'), headers: auth });
    const list = res.json().data;
    expect(list.map((item: { id: string }) => item.id)).toEqual([second, first]);
    expect(list[1].flaggedCount).toBe(2);
    expect(list[1]).not.toHaveProperty('fileKey');
  });

  it('returns the report with tests and explanations, without the storage key', async () => {
    const id = await uploadReportId();
    const [hb] = await seedParsedTests(ctx.db, id, [{ name: 'Hemoglobin', value: '9.1', unit: 'g/dL', range: '13 - 17', flag: 'low' }]);
    await ctx.db.query(
      `INSERT INTO explanations (report_id, test_result_id, kind, flag, title, body, tips, see_doctor, sources, generated_by)
       VALUES ($1, $2, 'test', 'low', 'Low hemoglobin', 'Body', '["Eat iron-rich foods"]', 'routine',
               '[{"name":"MedlinePlus","url":"https://medlineplus.gov/x","kb_entry_id":"internal"}]', 'ai'),
              ($1, NULL, 'summary', NULL, 'Summary', '1 value needs attention', '[]', 'routine', '[]', 'template')`,
      [id, hb],
    );

    const res = await ctx.app.inject({ method: 'GET', url: api(`/reports/${id}`), headers: auth });
    expect(res.statusCode).toBe(200);
    const { report, tests, explanations } = res.json().data;
    expect(report).toMatchObject({ id, status: 'needs_review' });
    expect(report).not.toHaveProperty('fileKey');
    expect(tests[0]).toMatchObject({ name: 'Hemoglobin', value: '9.1', unit: 'g/dL', referenceRange: '13 - 17', flag: 'low', userEdited: false });
    expect(explanations.map((e: { kind: string }) => e.kind)).toEqual(['summary', 'test']);
    expect(explanations[1].sources).toEqual([{ name: 'MedlinePlus', url: 'https://medlineplus.gov/x' }]);
  });

  it("returns 404, not 403, for another user's report, on every route", async () => {
    const id = await uploadReportId();
    const stranger = await signUp(ctx.app);
    const routes: [string, string][] = [
      ['GET', `/reports/${id}`],
      ['GET', `/reports/${id}/file`],
      ['POST', `/reports/${id}/confirm`],
      ['POST', `/reports/${id}/retry`],
      ['DELETE', `/reports/${id}`],
    ];
    for (const [method, url] of routes) {
      const res = await ctx.app.inject({ method: method as 'GET', url: api(url), headers: stranger.auth });
      expect(res.statusCode, `${method} ${url}`).toBe(404);
    }
    const put = await ctx.app.inject({ method: 'PUT', url: api(`/reports/${id}/tests`), headers: stranger.auth, payload: { tests: [] } });
    expect(put.statusCode).toBe(404);
    expect(ctx.storage.files.size).toBe(1);
  });

  it('rejects a malformed id with a validation error', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: api('/reports/not-a-uuid'), headers: auth });
    expect(res.statusCode).toBe(400);
  });

  it('streams the original file privately', async () => {
    const id = await uploadReportId();
    const res = await ctx.app.inject({ method: 'GET', url: api(`/reports/${id}/file`), headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.rawPayload.equals(PDF_BYTES)).toBe(true);
  });
});

describe('review and confirm', () => {
  it('only allows edits while the report needs review', async () => {
    const id = await uploadReportId();
    const res = await ctx.app.inject({ method: 'PUT', url: api(`/reports/${id}/tests`), headers: auth, payload: { tests: [] } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('REPORT_NOT_EDITABLE');
  });

  it('keeps unchanged rows, marks edited and new rows, and drops removed rows', async () => {
    const id = await uploadReportId();
    const [hb, ldl, removed] = await seedParsedTests(ctx.db, id, [
      { name: 'Hemoglobin', value: '9.1', unit: 'g/dL', range: '13 - 17', flag: 'low' },
      { name: 'LDL', value: '162', unit: 'mg/dL', range: '< 100', flag: 'high' },
      { name: 'Noise', value: 'x' },
    ]);

    const payload = {
      tests: [
        { id: ldl, name: 'LDL', value: '126', unit: 'mg/dL', referenceRange: '< 100' },
        { id: hb, name: 'Hemoglobin', value: '9.1', unit: 'g/dL', referenceRange: '13 - 17' },
        { name: 'Vitamin D', value: '18', unit: 'ng/mL', referenceRange: '30 - 100' },
      ],
    };
    const res = await ctx.app.inject({ method: 'PUT', url: api(`/reports/${id}/tests`), headers: auth, payload });
    expect(res.statusCode).toBe(200);
    const tests = res.json().data.tests;
    expect(tests.map((t: { name: string }) => t.name)).toEqual(['LDL', 'Hemoglobin', 'Vitamin D']);
    expect(tests.map((t: { userEdited: boolean }) => t.userEdited)).toEqual([true, false, true]);
    expect(tests[0]).toMatchObject({ id: ldl, value: '126', flag: null, testCode: null });
    expect(tests[1]).toMatchObject({ id: hb, flag: 'low', testCode: 'hemoglobin' });
    expect(tests.some((t: { id: string }) => t.id === removed)).toBe(false);

    // The AI's original reading is kept on edited rows for the accuracy audit.
    const snapshot = await ctx.db.query('SELECT ai_snapshot FROM test_results WHERE id = $1', [ldl]);
    expect(snapshot.rows[0].ai_snapshot).toEqual({ source: 'ai' });
  });

  it('confirms: moves to explaining and queues an explain job, once', async () => {
    const id = await uploadReportId();
    await seedParsedTests(ctx.db, id, [{ name: 'LDL', value: '162' }]);

    const res = await ctx.app.inject({ method: 'POST', url: api(`/reports/${id}/confirm`), headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ id, status: 'explaining' });
    const jobs = await ctx.db.query(`SELECT type FROM jobs WHERE report_id = $1 ORDER BY created_at`, [id]);
    expect(jobs.rows.map((row) => row.type)).toEqual(['parse', 'explain']);

    const again = await ctx.app.inject({ method: 'POST', url: api(`/reports/${id}/confirm`), headers: auth });
    expect(again.statusCode).toBe(409);
    const edit = await ctx.app.inject({ method: 'PUT', url: api(`/reports/${id}/tests`), headers: auth, payload: { tests: [] } });
    expect(edit.statusCode).toBe(409);
  });

  it('refuses to confirm a report with no tests', async () => {
    const id = await uploadReportId();
    await seedParsedTests(ctx.db, id, []);
    const res = await ctx.app.inject({ method: 'POST', url: api(`/reports/${id}/confirm`), headers: auth });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('NO_TESTS');
  });
});

describe('retry and delete', () => {
  it('only retries failed reports, and sends them back to the failed step', async () => {
    const id = await uploadReportId();
    const notFailed = await ctx.app.inject({ method: 'POST', url: api(`/reports/${id}/retry`), headers: auth });
    expect(notFailed.statusCode).toBe(409);

    await ctx.db.query(`UPDATE reports SET status = 'failed', failed_step = 'explain', error_message = 'x' WHERE id = $1`, [id]);
    const res = await ctx.app.inject({ method: 'POST', url: api(`/reports/${id}/retry`), headers: auth });
    expect(res.json().data).toEqual({ id, status: 'explaining' });
    const { rows } = await ctx.db.query('SELECT error_message, failed_step FROM reports WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ error_message: null, failed_step: null });
    const jobs = await ctx.db.query(`SELECT count(*)::int AS n FROM jobs WHERE report_id = $1 AND type = 'explain'`, [id]);
    expect(jobs.rows[0].n).toBe(1);
  });

  it('deletes the report, its file, rows and jobs', async () => {
    const id = await uploadReportId();
    await seedParsedTests(ctx.db, id, [{ name: 'LDL', value: '162' }]);
    const res = await ctx.app.inject({ method: 'DELETE', url: api(`/reports/${id}`), headers: auth });
    expect(res.statusCode).toBe(204);
    expect(ctx.storage.files.size).toBe(0);
    const { rows } = await ctx.db.query(
      'SELECT (SELECT count(*) FROM reports)::int AS r, (SELECT count(*) FROM test_results)::int AS t, (SELECT count(*) FROM jobs)::int AS j',
    );
    expect(rows[0]).toEqual({ r: 0, t: 0, j: 0 });
  });
});

describe('framework behaviour', () => {
  it('serves health without auth and returns a request id', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/health' });
    expect(res.json()).toEqual({ success: true, data: { ok: true } });
    expect(res.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('uses the error envelope for unknown routes and bad JSON', async () => {
    const missing = await ctx.app.inject({ method: 'GET', url: api('/nope') });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Not found.' } });

    const badJson = await ctx.app.inject({
      method: 'POST',
      url: api('/auth/login'),
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });
    expect(badJson.statusCode).toBe(400);
    expect(badJson.json().success).toBe(false);
  });
});
