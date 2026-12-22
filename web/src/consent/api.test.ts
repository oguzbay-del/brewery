import { afterEach, describe, expect, it, vi } from 'vitest';
import { decideConsentRequest, getConsentRequest } from './api';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('consent api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the request with an encoded id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await getConsentRequest('a/b');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/me/oauth/requests/a%2Fb');
    expect(init.method).toBe('GET');
  });

  it('posts the decision', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ redirect_to: 'https://x.example' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await decideConsentRequest('abc', { decision: 'deny' });

    expect(result.redirect_to).toBe('https://x.example');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/me/oauth/requests/abc/decision');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"decision":"deny"}');
  });
});
