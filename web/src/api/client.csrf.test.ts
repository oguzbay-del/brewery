import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch, CSRF_HEADER, setCsrfToken } from './client';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sentHeader(call: unknown[] | undefined): string | null {
  const init = call?.[1] as RequestInit | undefined;
  return new Headers(init?.headers).get(CSRF_HEADER);
}

describe('CSRF token of a cookie session', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    setCsrfToken(null);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('keeps the token from GET /v1/me/session and sends it on a write', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: 's1', csrf_token: 'tok-1' }));
    await apiFetch('/v1/me/session');
    fetchMock.mockResolvedValueOnce(json(201, { id: 'w1' }));
    await apiFetch('/v1/workspaces', { body: { name: 'Home' } });
    expect(sentHeader(fetchMock.mock.calls[1])).toBe('tok-1');
  });

  it('keeps the token from a sign-in answer and sends none on the sign-in itself', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { session: { id: 's2', csrf_token: 'tok-2' } }));
    await apiFetch('/v1/auth/email/verify', { body: { token: 'x' } });
    expect(sentHeader(fetchMock.mock.calls[0])).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await apiFetch('/v1/me/sessions/s9', { method: 'DELETE' });
    expect(sentHeader(fetchMock.mock.calls[1])).toBe('tok-2');
  });

  it('sends no token on a read', async () => {
    setCsrfToken('tok-3');
    fetchMock.mockResolvedValueOnce(json(200, { items: [] }));
    await apiFetch('/v1/workspaces');
    expect(sentHeader(fetchMock.mock.calls[0])).toBeNull();
  });

  it('reads the session once and repeats a write that the server refused for the token', async () => {
    setCsrfToken('old');
    fetchMock
      .mockResolvedValueOnce(
        json(403, {
          code: 'forbidden',
          request_id: 'r1',
          errors: [{ field: CSRF_HEADER, code: 'csrf_invalid' }],
        }),
      )
      .mockResolvedValueOnce(json(200, { id: 's4', csrf_token: 'new' }))
      .mockResolvedValueOnce(json(201, { id: 'w2' }));
    await expect(apiFetch('/v1/workspaces', { body: { name: 'B' } })).resolves.toEqual({
      id: 'w2',
    });
    expect(sentHeader(fetchMock.mock.calls[0])).toBe('old');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/v1/me/session');
    expect(sentHeader(fetchMock.mock.calls[2])).toBe('new');
  });

  it('does not repeat a write a second time', async () => {
    const refused = () =>
      json(403, {
        code: 'forbidden',
        request_id: 'r2',
        errors: [{ field: CSRF_HEADER, code: 'csrf_invalid' }],
      });
    fetchMock
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(json(200, { id: 's5', csrf_token: 'tok-5' }))
      .mockResolvedValueOnce(refused());
    await expect(apiFetch('/v1/workspaces', { body: { name: 'C' } })).rejects.toMatchObject({
      status: 403,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
