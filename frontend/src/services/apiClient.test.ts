import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, getErrorMessage, request } from './apiClient';

/** Builds a JSON response. */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('request', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the data field of the envelope', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { id: 1 } })));
    await expect(request('/x')).resolves.toEqual({ id: 1 });
  });

  it('returns nothing for a 204 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(request('/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('normalizes the backend error shape', async () => {
    const body = { success: false, error: { code: 'BAD_FILE', message: 'Unreadable photo' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body, 422)));
    await expect(request('/x')).rejects.toMatchObject({ status: 422, code: 'BAD_FILE', message: 'Unreadable photo' });
  });

  it('survives a non-JSON error body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 502 })));
    await expect(request('/x')).rejects.toMatchObject({ status: 502, code: 'UNKNOWN' });
  });

  it('reports network failures as an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('failed')));
    await expect(request('/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('lets the browser set the multipart content type', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: null }));
    vi.stubGlobal('fetch', fetchMock);
    await request('/x', { method: 'POST', body: new FormData() });
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('Content-Type');
  });
});

describe('getErrorMessage', () => {
  it('uses the ApiError message but hides other errors', () => {
    expect(getErrorMessage(new ApiError(400, 'X', 'Shown'))).toBe('Shown');
    expect(getErrorMessage(new Error('stack details'))).not.toContain('stack details');
  });
});
