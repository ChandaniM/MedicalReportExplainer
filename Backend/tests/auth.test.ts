import { rm } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Own folder, set before the app (and its frozen config) is imported, so other test files never clash.
const UPLOAD_DIR = 'tmp-test-uploads-auth';
process.env.UPLOAD_DIR = UPLOAD_DIR;

const SIGNUP = '/api/v1/auth/signup';
const LOGIN = '/api/v1/auth/login';
const LOGOUT = '/api/v1/auth/logout';
const ME = '/api/v1/auth/me';
const UPLOAD = '/api/v1/reports/upload';
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const PASSWORD = 'a-good-password';

let app: import('express').Express;

beforeAll(async () => {
  app = (await import('../src/app.js')).createApp();
  // Uploads start a Gemini extraction in the background; answer it with an error so nothing leaves the machine.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 400 })));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(UPLOAD_DIR, { recursive: true, force: true });
});

/**
 * Signs up a new user and returns a client that keeps their session cookie.
 * @param email - Email for the new account
 */
async function newUser(email: string) {
  const agent = request.agent(app);
  const res = await agent.post(SIGNUP).send({ email, password: PASSWORD });
  expect(res.status).toBe(201);
  return agent;
}

describe('sign up, log in, log out', () => {
  it('signs up, sets an httpOnly session cookie, and knows who is logged in', async () => {
    const agent = request.agent(app);
    const res = await agent.post(SIGNUP).send({ email: '  Priya@Example.com ', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toEqual({ id: expect.any(String), email: 'priya@example.com' });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^mre_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const me = await agent.get(ME);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('priya@example.com');
  });

  it('logs in with the right password, and gives the same answer for a wrong password and an unknown email', async () => {
    await newUser('login@example.com');
    const ok = await request(app).post(LOGIN).send({ email: 'LOGIN@example.com', password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.headers['set-cookie']).toBeDefined();

    const wrongPassword = await request(app).post(LOGIN).send({ email: 'login@example.com', password: 'not-the-password' });
    const unknownEmail = await request(app).post(LOGIN).send({ email: 'nobody@example.com', password: PASSWORD });
    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ success: false, error: { code: 'INVALID_LOGIN', message: 'Email or password is wrong.' } });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('refuses a second account with the same email', async () => {
    await newUser('twice@example.com');
    const res = await request(app).post(SIGNUP).send({ email: 'Twice@example.com', password: 'another-password' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    // The first password still works: the account was not overwritten.
    expect((await request(app).post(LOGIN).send({ email: 'twice@example.com', password: PASSWORD })).status).toBe(200);
  });

  it.each([
    [{ email: 'not-an-email', password: PASSWORD }, 'Enter a valid email address'],
    [{ email: 'short@example.com', password: 'short' }, 'Password must be at least 8 characters'],
    [{ email: 'long@example.com', password: 'x'.repeat(129) }, 'Password can be up to 128 characters'],
  ])('rejects invalid sign-up details: %j', async (body, message) => {
    const res = await request(app).post(SIGNUP).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'VALIDATION_ERROR', message });
  });

  it('logs out: the cookie is cleared and the API no longer knows the user', async () => {
    const agent = await newUser('logout@example.com');
    const res = await agent.post(LOGOUT);
    expect(res.status).toBe(200);
    expect((res.headers['set-cookie'] as unknown as string[])[0]).toMatch(/mre_session=;/);
    expect((await agent.get(ME)).status).toBe(401);
  });

  it('refuses a forged or tampered session cookie', async () => {
    const res = await request(app).get(ME).set('Cookie', 'mre_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('reports are private to the user who uploaded them', () => {
  it('needs a login for every report route', async () => {
    const id = '3f1c2b9e-1d2a-4c3b-9a8e-123456789abc';
    const calls = [
      request(app).post(UPLOAD).attach('file', PDF, { filename: 'r.pdf', contentType: 'application/pdf' }),
      request(app).get(`/api/v1/reports/${id}`),
      request(app).put(`/api/v1/reports/${id}`).send({}),
      request(app).post(`/api/v1/reports/${id}/explain`),
      request(app).get(`/api/v1/reports/${id}/explanation`),
      request(app).get(`/api/v1/reports/${id}/questions`),
      request(app).post(`/api/v1/reports/${id}/questions`).send({ question: 'Is my hemoglobin ok?' }),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it("gives another user a plain 404 on every route of someone else's report", async () => {
    const owner = await newUser('owner@example.com');
    const stranger = await newUser('stranger@example.com');
    const upload = await owner.post(UPLOAD).attach('file', PDF, { filename: 'r.pdf', contentType: 'application/pdf' });
    expect(upload.status).toBe(201);
    const id = upload.body.data.id as string;

    // The owner can open it.
    expect((await owner.get(`/api/v1/reports/${id}`)).status).toBe(200);

    const attempts = [
      stranger.get(`/api/v1/reports/${id}`),
      stranger.put(`/api/v1/reports/${id}`).send({}),
      stranger.post(`/api/v1/reports/${id}/explain`),
      stranger.get(`/api/v1/reports/${id}/explanation`),
      stranger.get(`/api/v1/reports/${id}/questions`),
      stranger.post(`/api/v1/reports/${id}/questions`).send({ question: 'Is my hemoglobin ok?' }),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Report not found' } });
    }
  });
});
