import { afterEach, describe, expect, it, vi } from 'vitest';
import { listConnectedApps, removeConnectedApp } from './api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('connected apps api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads connected apps with the expected request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await listConnectedApps();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/me/connected-apps');
    expect(init.method).toBe('GET');
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
    expect(init.body).toBeUndefined();
  });

  it('removes a connected app with an encoded grant id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await removeConnectedApp('grant/one');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/me/connected-apps/grant%2Fone');
    expect(init.method).toBe('DELETE');
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
    expect(init.body).toBeUndefined();
  });
});
