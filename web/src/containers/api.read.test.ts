import { afterEach, describe, expect, it, vi } from 'vitest';
import { getContainer, listPackageTypes } from './api';

const workspaceId = 'work space/1';
const containerId = 'cont ainer/2';

type FetchInput = string | URL | { url: string };

function toUrl(input: FetchInput): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function stubFetch(): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: FetchInput) => {
      urls.push(toUrl(input));
      return Promise.resolve(
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
  return urls;
}

describe('container read URLs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('encodes the workspace and container ids in getContainer', async () => {
    const urls = stubFetch();

    await getContainer(workspaceId, containerId);

    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(encodeURIComponent(workspaceId));
    expect(urls[0]).toContain(encodeURIComponent(containerId));
    expect(urls[0]).not.toContain(workspaceId);
    expect(urls[0]).not.toContain(containerId);
  });

  it('encodes the workspace id in listPackageTypes', async () => {
    const urls = stubFetch();

    await listPackageTypes(workspaceId);

    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(encodeURIComponent(workspaceId));
    expect(urls[0]).not.toContain(workspaceId);
  });
});
