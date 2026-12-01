import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { listRecipes } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('sends an encoded workspace and every supported query parameter', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
  await listRecipes(
    'ws / 1',
    {
      q: 'pale ale',
      folder_id: 'folder',
      tag_id: 'tag',
      favorite: true,
      kind: 'mead',
      limit: 20,
      cursor: 'a+b',
      sort: '-name',
    },
    signal,
  );
  const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
  const [path, query] = url.split('?');
  expect(path).toBe('/v1/workspaces/ws%20%2F%201/recipes');
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
    q: 'pale ale',
    folder_id: 'folder',
    tag_id: 'tag',
    favorite: 'true',
    kind: 'mead',
    limit: '20',
    cursor: 'a+b',
    sort: '-name',
  });
  expect(options).toEqual({ signal });
});

it('omits empty optional parameters', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ items: [] });
  await listRecipes('ws', { q: '' });
  expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/recipes', { signal: undefined });
});
