import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { api, createTestContext, multipartFile, PDF_BYTES, resetDatabase, signUp, type TestContext } from '../helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ LOGIN_ATTEMPTS_PER_MINUTE: '3' });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});
beforeEach(async () => {
  await resetDatabase(ctx.db);
});

const SIGNUP = { email: 'Asha@Example.com', password: 'correct-horse', name: 'Asha', consent: true };

describe('auth', () => {
  it('signs up, stores consent and a bcrypt hash, and never returns the hash', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: api('/auth/signup'), payload: SIGNUP });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.token).toEqual(expect.any(String));
    expect(body.data.user).toMatchObject({ email: 'asha@example.com', name: 'Asha' });
    expect(JSON.stringify(body)).not.toContain('password');

    const { rows } = await ctx.db.query('SELECT password_hash, consent_at FROM users');
    expect(rows[0].password_hash).toMatch(/^\$2b\$12\$/);
    expect(rows[0].consent_at).toBeInstanceOf(Date);
  });

  it('refuses signup without consent', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: api('/auth/signup'), payload: { ...SIGNUP, consent: false } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(res.json().error.details[0].field).toBe('consent');
  });

  it('refuses a second account with the same email in any case', async () => {
    await ctx.app.inject({ method: 'POST', url: api('/auth/signup'), payload: SIGNUP });
    const res = await ctx.app.inject({ method: 'POST', url: api('/auth/signup'), payload: { ...SIGNUP, email: 'asha@example.com' } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EMAIL_TAKEN');
  });

  it('logs in with the right password and gives the same error for a wrong password or unknown email', async () => {
    await ctx.app.inject({ method: 'POST', url: api('/auth/signup'), payload: SIGNUP });
    const good = await ctx.app.inject({ method: 'POST', url: api('/auth/login'), payload: { email: 'asha@example.com', password: 'correct-horse' } });
    expect(good.statusCode).toBe(200);

    const wrong = await ctx.app.inject({ method: 'POST', url: api('/auth/login'), payload: { email: 'asha@example.com', password: 'nope' } });
    const unknown = await ctx.app.inject({ method: 'POST', url: api('/auth/login'), payload: { email: 'who@example.com', password: 'nope' } });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().error).toEqual(unknown.json().error);
  });

  it('rate-limits login attempts per IP', async () => {
    const attempt = () =>
      ctx.app.inject({ method: 'POST', url: api('/auth/login'), payload: { email: 'x@example.com', password: 'nope' }, remoteAddress: '10.0.0.9' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).statusCode).toBe(401);
    const blocked = await attempt();
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
  });

  it('requires a valid token for /me', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: api('/me') })).statusCode).toBe(401);
    const bad = await ctx.app.inject({ method: 'GET', url: api('/me'), headers: { authorization: 'Bearer nope' } });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe('UNAUTHORIZED');

    const { auth } = await signUp(ctx.app);
    const me = await ctx.app.inject({ method: 'GET', url: api('/me'), headers: auth });
    expect(me.statusCode).toBe(200);
    expect(me.json().data.name).toBe('Test User');
  });

  it('deletes the account, its reports and its files', async () => {
    const { auth, userId } = await signUp(ctx.app);
    const upload = multipartFile(PDF_BYTES);
    await ctx.app.inject({ method: 'POST', url: api('/reports'), headers: { ...auth, ...upload.headers }, payload: upload.payload });
    expect(ctx.storage.files.size).toBe(1);

    const res = await ctx.app.inject({ method: 'DELETE', url: api('/me'), headers: auth });
    expect(res.statusCode).toBe(204);
    expect(ctx.storage.files.size).toBe(0);
    const { rows } = await ctx.db.query('SELECT (SELECT count(*) FROM users WHERE id = $1)::int AS users, (SELECT count(*) FROM reports)::int AS reports, (SELECT count(*) FROM jobs)::int AS jobs', [userId]);
    expect(rows[0]).toEqual({ users: 0, reports: 0, jobs: 0 });
  });

  it('keeps the account when its files cannot be deleted', async () => {
    const { auth, userId } = await signUp(ctx.app);
    const upload = multipartFile(PDF_BYTES);
    await ctx.app.inject({ method: 'POST', url: api('/reports'), headers: { ...auth, ...upload.headers }, payload: upload.payload });
    const original = ctx.storage.remove;
    ctx.storage.remove = async () => {
      throw new Error('S3 down');
    };
    try {
      const res = await ctx.app.inject({ method: 'DELETE', url: api('/me'), headers: auth });
      expect(res.statusCode).toBe(502);
      expect(res.json().error.code).toBe('STORAGE_ERROR');
      expect((await ctx.db.query('SELECT 1 FROM users WHERE id = $1', [userId])).rowCount).toBe(1);
    } finally {
      ctx.storage.remove = original;
    }
  });
});
