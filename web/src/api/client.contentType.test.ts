import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, apiFetchResponse, apiUrl, newUuid } from './client';

function okResponse(body: unknown = { ok: true }): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', etag: '"v2"' },
  });
}

function stubFetch(response: Response = okResponse()) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof vi.fn>): [string, RequestInit] {
  const call = fetchMock.mock.calls.at(-1);
  if (!call) throw new Error('fetch was not called');
  return call as [string, RequestInit];
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('apiFetch contentType', () => {
  it('uses application/json when the option is not set', async () => {
    const fetchMock = stubFetch();
    await apiFetch('/v1/recipes', { method: 'POST', body: { name: 'Ale' } });

    const [, init] = lastCall(fetchMock);
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
    expect(init.body).toBe(JSON.stringify({ name: 'Ale' }));
  });

  it('sends a merge-patch body as JSON text with the merge-patch type', async () => {
    const fetchMock = stubFetch();
    await apiFetch('/v1/recipes/1', {
      method: 'PATCH',
      body: { name: 'Lager' },
      contentType: 'application/merge-patch+json',
      ifMatch: '"3"',
    });

    const [url, init] = lastCall(fetchMock);
    const headers = new Headers(init.headers);
    expect(url).toBe('/v1/recipes/1');
    expect(init.method).toBe('PATCH');
    expect(init.credentials).toBe('include');
    expect(headers.get('Content-Type')).toBe('application/merge-patch+json');
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('If-Match')).toBe('"3"');
    expect(headers.get('X-Request-ID')).toEqual(expect.any(String));
    expect(init.body).toBe(JSON.stringify({ name: 'Lager' }));
  });

  it('sends a raw body without change and defaults the method to POST', async () => {
    const fetchMock = stubFetch();
    const file = new File(['<recipes/>'], 'recipe.xml', { type: 'text/xml' });
    await apiFetch('/v1/workspaces/ws/imports', {
      rawBody: file,
      contentType: 'application/octet-stream',
      idempotencyKey: 'key-1',
    });

    const [, init] = lastCall(fetchMock);
    const headers = new Headers(init.headers);
    expect(init.method).toBe('POST');
    expect(init.body).toBe(file);
    expect(headers.get('Content-Type')).toBe('application/octet-stream');
    expect(headers.get('Idempotency-Key')).toBe('key-1');
  });

  it('sends no Content-Type without a body', async () => {
    const fetchMock = stubFetch();
    await apiFetch('/v1/recipes', { contentType: 'application/merge-patch+json' });

    const [, init] = lastCall(fetchMock);
    expect(init.method).toBe('GET');
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });
});

describe('apiFetchResponse', () => {
  it('returns the response so the caller can read headers', async () => {
    stubFetch(okResponse({ version: 2 }));
    const response = await apiFetchResponse('/v1/recipe-versions/1', {
      method: 'PATCH',
      body: {},
      contentType: 'application/merge-patch+json',
    });

    expect(response.headers.get('etag')).toBe('"v2"');
    await expect(response.json()).resolves.toEqual({ version: 2 });
  });
});

describe('apiUrl', () => {
  it('adds the base URL without a double slash', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com/');
    expect(apiUrl('/v1/exports/1')).toBe('https://api.example.com/v1/exports/1');
    expect(apiUrl('v1/exports/1')).toBe('https://api.example.com/v1/exports/1');
  });

  it('keeps an absolute URL', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com');
    expect(apiUrl('https://files.example.com/a.pdf')).toBe('https://files.example.com/a.pdf');
  });

  it('uses the base URL for requests', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com/');
    const fetchMock = stubFetch();
    await apiFetch('/v1/me');
    expect(lastCall(fetchMock)[0]).toBe('https://api.example.com/v1/me');
  });
});

describe('newUuid', () => {
  it('returns distinct version 4 UUIDs', () => {
    const first = newUuid();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(newUuid()).not.toBe(first);
  });
});
