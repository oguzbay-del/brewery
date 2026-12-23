import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../api/client';
import { searchTypes, searchWorkspace } from './api';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('encodes the workspace and query and sends only supported categories', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ items: [] });
  const signal = new AbortController().signal;
  for (const type of searchTypes) {
    await searchWorkspace('ws / 1', 'citra & pale +', type, signal);
    const [url, options] = vi.mocked(apiFetch).mock.lastCall!;
    const [path, query] = url.split('?');
    expect(path).toBe('/v1/workspaces/ws%20%2F%201/search');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      q: 'citra & pale +',
      types: type,
    });
    expect(options).toEqual({ signal });
  }
  await searchWorkspace('ws', 'citra', 'all', signal);
  expect(apiFetch).toHaveBeenLastCalledWith('/v1/workspaces/ws/search?q=citra', { signal });
});

it('accepts the id of a library ingredient (md5, no RFC version bits)', async () => {
  const item = {
    type: 'ingredient',
    id: 'e4da3b7f-bbce-2345-0777-2b0674a318d5',
    title: 'Citra',
    subtitle: 'hop',
    rank: 0.06,
  };
  vi.mocked(apiFetch).mockResolvedValue({ items: [item] });
  await expect(
    searchWorkspace('ws', 'citra', 'all', new AbortController().signal),
  ).resolves.toEqual({ items: [item] });
});

it('rejects search results that do not match the API contract', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({
    items: [
      {
        type: 'unknown',
        id: '0192f1c0-7a3b-7000-8000-00000000000b',
        title: 'Invalid',
        rank: 1,
      },
    ],
  });

  await expect(searchWorkspace('ws', 'invalid', 'all', signal)).rejects.toThrow(
    'Invalid search result',
  );

  vi.mocked(apiFetch).mockResolvedValue({ items: [{ type: 'recipe' }] });
  await expect(searchWorkspace('ws', 'invalid', 'all', signal)).rejects.toThrow(
    'Invalid search result',
  );
});
