import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { listContainers } from './api';

const workspaceId = '0192f1c0-7a3b-7000-8000-00000000000a';
const containersPath = `/v1/workspaces/${workspaceId}/containers`;

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function calledUrl(mock: Mock): URL {
  expect(mock).toHaveBeenCalledTimes(1);
  const call = mock.mock.calls[0];
  if (!call) {
    throw new Error('fetch was not called');
  }
  const input: unknown = call[0];
  if (typeof input !== 'string') {
    throw new Error('fetch input is not a URL string');
  }
  return new URL(input, 'http://localhost');
}

describe('listContainers query string', () => {
  let fetchMock: Mock;

  beforeEach(() => {
    fetchMock = vi.fn();
    fetchMock.mockResolvedValue(json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds no query string when called without parameters', async () => {
    await listContainers(workspaceId, {});

    const url = calledUrl(fetchMock);

    expect(url.pathname.endsWith(containersPath)).toBe(true);
    expect(url.search).toBe('');
  });

  it('sends status and cursor as encoded query parameters', async () => {
    const cursor = 'next/token?page=1';

    await listContainers(workspaceId, { status: 'out', cursor });

    const url = calledUrl(fetchMock);

    expect(url.pathname.endsWith(containersPath)).toBe(true);
    expect(url.searchParams.get('status')).toBe('out');
    expect(url.searchParams.get('cursor')).toBe(cursor);
    expect(url.search).toContain('status=out');
    expect(url.search).toContain('cursor=next%2Ftoken%3Fpage%3D1');
  });

  it('does not send a null cursor', async () => {
    await listContainers(workspaceId, { status: 'clean', cursor: null });

    const url = calledUrl(fetchMock);

    expect(url.pathname.endsWith(containersPath)).toBe(true);
    expect(url.searchParams.get('status')).toBe('clean');
    expect(url.searchParams.has('cursor')).toBe(false);
    expect(url.search).not.toContain('cursor');
  });
});
