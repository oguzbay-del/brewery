import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, CSRF_HEADER, setCsrfToken } from './client';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type SessionInfo = components['schemas']['SessionInfo'];

/** The part of `SessionInfo` that the client reads, typed from the contract. */
function session(token: string, user = 'u1') {
  return {
    session: { csrf_token: token } satisfies Partial<SessionInfo['session']>,
    user: { id: user } satisfies Partial<SessionInfo['user']>,
  };
}

/** The server answer for a refused token (`check_csrf` writes the name in lower case). */
function refused(): Response {
  return json(403, {
    code: 'forbidden',
    request_id: 'r1',
    errors: [{ field: 'x-csrf-token', code: 'csrf_invalid' }],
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
    fetchMock.mockResolvedValueOnce(json(200, session('tok-1')));
    await apiFetch('/v1/me/session');
    fetchMock.mockResolvedValueOnce(json(201, { id: 'w1' }));
    await apiFetch('/v1/workspaces', { body: { name: 'Home' } });
    expect(sentHeader(fetchMock.mock.calls[1])).toBe('tok-1');
  });

  it('keeps the token from a sign-in answer and sends none on the sign-in itself', async () => {
    fetchMock.mockResolvedValueOnce(json(200, session('tok-2')));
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
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(json(200, session('new')))
      .mockResolvedValueOnce(json(201, { id: 'w2' }));
    await expect(apiFetch('/v1/workspaces', { body: { name: 'B' } })).resolves.toEqual({
      id: 'w2',
    });
    expect(sentHeader(fetchMock.mock.calls[0])).toBe('old');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/v1/me/session');
    expect(sentHeader(fetchMock.mock.calls[2])).toBe('new');
  });

  it('reads the token after a page load before the repeat of a write', async () => {
    fetchMock
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(json(200, session('tok-4')))
      .mockResolvedValueOnce(json(201, { id: 'w3' }));
    await apiFetch('/v1/workspaces', { body: { name: 'D' } });
    expect(sentHeader(fetchMock.mock.calls[2])).toBe('tok-4');
  });

  it('replaces a stale token of the caller in the repeat', async () => {
    fetchMock
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(json(200, session('fresh')))
      .mockResolvedValueOnce(json(200, {}));
    await apiFetch('/v1/billing/portal', { body: {}, headers: { [CSRF_HEADER]: 'stale' } });
    expect(sentHeader(fetchMock.mock.calls[2])).toBe('fresh');
  });

  it('does not repeat a write when another user signed in', async () => {
    fetchMock.mockResolvedValueOnce(json(200, session('tok-a', 'user-a')));
    await apiFetch('/v1/me/session');
    fetchMock
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(json(200, session('tok-b', 'user-b')));
    await expect(apiFetch('/v1/me/deletion', { body: {} })).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not repeat a write a second time', async () => {
    setCsrfToken('old');
    fetchMock
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(json(200, session('tok-5')))
      .mockResolvedValueOnce(refused());
    await expect(apiFetch('/v1/workspaces', { body: { name: 'C' } })).rejects.toMatchObject({
      status: 403,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
