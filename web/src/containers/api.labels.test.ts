import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { printLabels } from './api';

const PDF_BODY = '%PDF-1.4';

function pdfResponse(): Response {
  return new Response(PDF_BODY, {
    status: 200,
    headers: { 'Content-Type': 'application/pdf' },
  });
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function getFetchCall(): { url: string; init?: RequestInit } {
  const mock = vi.mocked(fetch);
  const call = mock.mock.calls[0];
  if (!call) throw new Error('fetch was not called');
  const [input, init] = call;
  return { url: urlOf(input), init };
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

    const { url, init } = getFetchCall();

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(url).toContain('/v1/workspaces/ws-1/labels?paper=a4');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      targets: [
        { kind: 'container', id: 'c1' },
        { kind: 'container', id: 'c2' },
      ],
    });

    expect(result.type).toBe('application/pdf');
    expect(result.size).toBe(PDF_BODY.length);
    await expect(result.text()).resolves.toBe(PDF_BODY);
  });

  it('sends paper=letter when requested', async () => {
    await printLabels('ws-1', ['c1'], 'letter');

    const { url } = getFetchCall();

    expect(url).toContain('/v1/workspaces/ws-1/labels?paper=letter');
  });
});
