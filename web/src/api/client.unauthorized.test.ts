import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, apiFetchBlob, onUnauthorized, UNAUTHORIZED_EVENT } from './client';
import { ApiError } from './errors';

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ code, status, title: code, type: `/errors/${code}` }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function stubFetch(status: number, code: string): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => Promise.resolve(problem(status, code))),
  );
}

describe('onUnauthorized', () => {
  const cleanups: Array<() => void> = [];

  function subscribe(listener: Parameters<typeof onUnauthorized>[0]): () => void {
    const unsubscribe = onUnauthorized(listener);
    cleanups.push(unsubscribe);
    return unsubscribe;
  }

  afterEach(() => {
    cleanups.splice(0).forEach((unsubscribe) => unsubscribe());
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('dispatches one window event per 401 response and still throws ApiError', async () => {
    stubFetch(401, 'unauthenticated');
    const listener = vi.fn();
    subscribe(listener);

    const request = apiFetch('/v1/workspaces/ws/recipes');
    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({ status: 401 });

    expect(listener).toHaveBeenCalledTimes(1);
    const detail = listener.mock.calls[0]?.[0] as { path: string; error: ApiError };
    expect(detail.path).toBe('/v1/workspaces/ws/recipes');
    expect(detail.error).toBeInstanceOf(ApiError);
    expect(detail.error.status).toBe(401);

    await expect(apiFetch('/v1/me')).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('uses the exported event name on window', async () => {
    stubFetch(401, 'unauthenticated');
    const handler = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, handler);
    try {
      await expect(apiFetch('/v1/me')).rejects.toBeInstanceOf(ApiError);
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, handler);
    }
    expect(UNAUTHORIZED_EVENT).toBe('gristora:unauthorized');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('dispatches for file requests too', async () => {
    stubFetch(401, 'unauthenticated');
    const listener = vi.fn();
    subscribe(listener);

    await expect(apiFetchBlob('/v1/batches/1/sheet')).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not dispatch for paths under /v1/auth/', async () => {
    stubFetch(401, 'unauthenticated');
    const listener = vi.fn();
    subscribe(listener);

    await expect(apiFetch('/v1/auth/login', { body: {} })).rejects.toMatchObject({ status: 401 });
    await expect(apiFetch('/v1/auth/session')).rejects.toMatchObject({ status: 401 });
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not dispatch for /v1/auth/ paths behind an absolute base URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com/');
    stubFetch(401, 'unauthenticated');
    const listener = vi.fn();
    subscribe(listener);

    await expect(apiFetch('/v1/auth/session')).rejects.toMatchObject({ status: 401 });
    await expect(apiFetch('https://api.example.com/v1/auth/session')).rejects.toMatchObject({
      status: 401,
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not dispatch for other errors', async () => {
    stubFetch(403, 'forbidden');
    const listener = vi.fn();
    subscribe(listener);

    await expect(apiFetch('/v1/me')).rejects.toMatchObject({ status: 403 });
    expect(listener).not.toHaveBeenCalled();
  });

  it('stops calling the listener after unsubscribe', async () => {
    stubFetch(401, 'unauthenticated');
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    unsubscribe();

    await expect(apiFetch('/v1/me')).rejects.toBeInstanceOf(ApiError);
    expect(listener).not.toHaveBeenCalled();
  });
});
