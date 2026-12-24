import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONTAINER_STATUSES,
  createContainers,
  getContainer,
  listContainers,
  listPackageTypes,
  printLabels,
  retireContainer,
  scanResolve,
} from './api';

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

describe('listContainers', () => {
  it('builds the containers URL with query params', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await listContainers('ws/1', { status: 'clean', cursor: 'abc' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('/v1/workspaces/ws%2F1/containers?status=clean&cursor=abc');
  });

  it('omits query params when query is empty', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await listContainers('ws/1', {});

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('/v1/workspaces/ws%2F1/containers');
  });
});

describe('listPackageTypes', () => {
  it('requests the package-types endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await listPackageTypes('ws/1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('/v1/workspaces/ws%2F1/package-types');
  });
});

describe('scanResolve', () => {
  it('sends a POST with the code in the body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ kind: 'container' }));
    vi.stubGlobal('fetch', fetchMock);

    await scanResolve('ws/1', 'QR-42');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/v1/workspaces/ws%2F1/scan/resolve');
    expect(opts.method).toBe('POST');
    expect(opts.body).toBe(JSON.stringify({ code: 'QR-42' }));
  });
});

describe('createContainers', () => {
  it('sends a POST with the request body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ created: [] }));
    vi.stubGlobal('fetch', fetchMock);

    const body = { containers: [{ type: 'box' }] };
    await createContainers('ws/1', body);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/v1/workspaces/ws%2F1/containers');
    expect(opts.method).toBe('POST');
    expect(opts.body).toBe(JSON.stringify(body));
  });
});

describe('retireContainer', () => {
  it('sends a POST with the note in the body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'c1' }));
    vi.stubGlobal('fetch', fetchMock);

    await retireContainer('ws/1', 'c 1', 'damaged');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/v1/workspaces/ws%2F1/containers/c%201/retire');
    expect(opts.method).toBe('POST');
    expect(opts.body).toBe(JSON.stringify({ note: 'damaged' }));
  });

  it('sends an empty body when note is empty', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'c1' }));
    vi.stubGlobal('fetch', fetchMock);

    await retireContainer('ws/1', 'c1', '');

    const [, opts] = fetchMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(opts.body).toBe(JSON.stringify({}));
  });
});

describe('printLabels', () => {
  it('sends a POST with targets and paper size in the URL', async () => {
    const blob = new Blob(['pdf-data']);
    const fetchMock = vi.fn().mockResolvedValue(new Response(blob, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await printLabels('ws/1', ['c1', 'c2'], 'a4');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/v1/workspaces/ws%2F1/labels?paper=a4');
    expect(opts.method).toBe('POST');
    expect(opts.body).toBe(
      JSON.stringify({
        targets: [
          { kind: 'container', id: 'c1' },
          { kind: 'container', id: 'c2' },
        ],
      }),
    );
  });
});
