import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanResolve } from './api';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const containerId = '22222222-2222-4222-8222-222222222222';

const resolution = {
  kind: 'container',
  id: containerId,
  scan_code_id: '0192f1c0-7a3b-7000-8000-000000000001',
  label: 'KEG-0001',
  actions: ['view', 'change_status'],
  container: null,
  lot: null,
  vessel: null,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('scanResolve', () => {
  it('posts the scanned code to the scan resolve operation', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      void url;
      void init;
      return Promise.resolve(json(resolution));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(scanResolve(workspaceId, 'KEG-0001')).resolves.toEqual(resolution);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).includes(`/v1/workspaces/${workspaceId}/scan/resolve`),
    );
    expect(call).toBeDefined();
    expect(call?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ code: 'KEG-0001' });
  });

  it('sends no query string and no idempotency key', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      void url;
      void init;
      return Promise.resolve(json(resolution));
    });
    vi.stubGlobal('fetch', fetchMock);

    await scanResolve(workspaceId, 'KEG-0042');

    const call = fetchMock.mock.calls[0];
    expect(call).toBeDefined();
    expect(String(call?.[0])).not.toContain('?');
    const headers = new Headers(call?.[1]?.headers);
    expect(headers.get('Idempotency-Key')).toBeNull();
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ code: 'KEG-0042' });
  });

  it('rejects when the API does not know the code', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        json(
          {
            code: 'not_found',
            status: 404,
            title: 'Not found',
            type: '/errors/not_found',
          },
          404,
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(scanResolve(workspaceId, 'NOPE')).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
