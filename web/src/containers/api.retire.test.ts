import { afterEach, describe, expect, it, vi } from 'vitest';

import { retireContainer } from './api';

const workspaceId = 'ws-0001';
const containerId = 'container-0001';

interface CapturedRequest {
  url: string;
  init?: RequestInit;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(): CapturedRequest[] {
  const requests: CapturedRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      requests.push({ url: String(url), init });
      return Promise.resolve(json({}));
    }),
  );
  return requests;
}

function firstRequest(requests: CapturedRequest[]): CapturedRequest {
  const request = requests[0];
  if (request === undefined) throw new Error('fetch was not called');
  return request;
}

function bodyOf(requests: CapturedRequest[]): unknown {
  const body = firstRequest(requests).init?.body;
  if (typeof body !== 'string') throw new Error('request body is not a string');
  return JSON.parse(body) as unknown;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('retireContainer', () => {
  it('sends a non-empty note in the body', async () => {
    const requests = stubFetch();

    await retireContainer(workspaceId, containerId, 'Kapak çatlaktır.');

    expect(requests).toHaveLength(1);
    expect(bodyOf(requests)).toEqual({ note: 'Kapak çatlaktır.' });
  });

  it('sends an empty body when the note is empty', async () => {
    const requests = stubFetch();

    await retireContainer(workspaceId, containerId, '');

    expect(requests).toHaveLength(1);
    expect(bodyOf(requests)).toEqual({});
  });

  it('posts to the retire path of the container', async () => {
    const requests = stubFetch();

    await retireContainer(workspaceId, containerId, '');

    const request = firstRequest(requests);
    expect(request.init?.method).toBe('POST');
    expect(request.url.endsWith('/retire')).toBe(true);
    expect(request.url).toContain(`/v1/workspaces/${workspaceId}/containers/${containerId}/retire`);
  });
});
