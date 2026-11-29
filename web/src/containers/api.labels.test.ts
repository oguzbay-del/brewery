import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { printLabels } from './api';

function pdfResponse(): Response {
  return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
    status: 200,
    headers: { 'Content-Type': 'application/pdf' },
  });
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function getFetchCall(): {
  fetchMock: ReturnType<typeof vi.mocked<typeof fetch>>;
  url: string;
  init?: RequestInit;
} {
  const fetchMock = vi.mocked(fetch);
  const call = fetchMock.mock.calls[0];
  if (!call) throw new Error('fetch was not called');
  const [input, init] = call;
  return { fetchMock, url: urlOf(input), init };
}

describe('printLabels', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(pdfResponse())),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts container targets with a4 paper and returns the blob', async () => {
    const result = await printLabels('ws-1', ['c1', 'c2'], 'a4');

    const { fetchMock, url, init } = getFetchCall();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(url).toContain('/v1/workspaces/ws-1/labels?paper=a4');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      targets: [
        { kind: 'container', id: 'c1' },
        { kind: 'container', id: 'c2' },
      ],
    });
    expect(result).toBeInstanceOf(Blob);
    await expect(result.text()).resolves.toBe('%PDF-1.4');
  });

  it('sends paper=letter when requested', async () => {
    await printLabels('ws-1', ['c1'], 'letter');

    const { url } = getFetchCall();

    expect(url).toContain('/v1/workspaces/ws-1/labels?paper=letter');
  });
});
