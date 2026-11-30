import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTAINER_STATUSES, getContainer } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('getContainer', () => {
  it('builds the encoded single-container URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'container-1' }));
    vi.stubGlobal('fetch', fetchMock);

    await getContainer('ws/1', 'container 1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('/v1/workspaces/ws%2F1/containers/container%201');
  });
});

describe('CONTAINER_STATUSES', () => {
  it('declares exactly the six container statuses', () => {
    expect(CONTAINER_STATUSES).toEqual([
      'clean',
      'filled',
      'out',
      'dirty',
      'maintenance',
      'retired',
    ]);
  });
});
