import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { config } from '../src/config/index.js';
import { makePdf } from './fixtures.js';

const app = createApp();
const UPLOAD_URL = '/api/v1/reports/upload';
const PDF = makePdf('Hemoglobin 13.5 g/dL');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);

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
  ])('stores %s and returns its metadata', async (filename, contentType, bytes) => {
    const res = await request(app).post(UPLOAD_URL).attach('file', bytes, { filename, contentType });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ originalName: filename, mimeType: contentType, sizeBytes: bytes.length });
  });

  it('writes a JSON file with the PDF text next to the stored file', async () => {
    const res = await request(app).post(UPLOAD_URL).attach('file', PDF, { filename: 'report.pdf', contentType: 'application/pdf' });
    const json = JSON.parse(await readFile(path.join(config.uploadDir, `${res.body.data.id}.json`), 'utf8'));

    expect(json).toMatchObject({ id: res.body.data.id, originalName: 'report.pdf', mimeType: 'application/pdf' });
    expect(json.parser).toBe('pdfplumber');
    expect(json.pages[0]).toMatchObject({ page: 1, text: 'Hemoglobin 13.5 g/dL' });
  });

  it('writes a JSON file with no pages for an image', async () => {
    const res = await request(app).post(UPLOAD_URL).attach('file', PNG, { filename: 'scan.png', contentType: 'image/png' });
    const json = JSON.parse(await readFile(path.join(config.uploadDir, `${res.body.data.id}.json`), 'utf8'));
    expect(json.pages).toEqual([]);
  });

  it('returns 422 when a PDF cannot be parsed', async () => {
    const broken = Buffer.from('%PDF-1.4\nbroken');
    const res = await request(app).post(UPLOAD_URL).attach('file', broken, { filename: 'broken.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('UNREADABLE_FILE');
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
    const res = await request(app)
      .post(UPLOAD_URL)
      .attach('file', Buffer.from('not a pdf'), { filename: 'fake.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('returns 413 when the file is too large', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(config.maxFileSizeBytes)]);
    const res = await request(app).post(UPLOAD_URL).attach('file', big, { filename: 'big.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('returns 400 when more than one file is sent', async () => {
    const pdf = { filename: 'a.pdf', contentType: 'application/pdf' };
    const res = await request(app).post(UPLOAD_URL).attach('file', PDF, pdf).attach('file', PDF, pdf);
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
