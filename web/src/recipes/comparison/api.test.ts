import { beforeEach, expect, it, vi } from 'vitest';
import { compareVersions, listVersions } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));
import { apiFetch } from '../../api/client';

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
});

it('encodes IDs and validates version pages', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch)
    .mockResolvedValueOnce({
      items: [{ id: 'a', number: 1, status: 'draft' }],
      next_cursor: 'next',
    })
    .mockResolvedValueOnce({
      items: [
        { id: 'a', number: 1, status: 'draft' },
        { id: 'b', number: 2, status: 'approved' },
      ],
      next_cursor: null,
    });
  await expect(listVersions('w/s', 'r/1', signal)).resolves.toHaveLength(2);
  expect(apiFetch).toHaveBeenNthCalledWith(
    1,
    '/v1/workspaces/w%2Fs/recipes/r%2F1/versions?limit=200',
    { signal },
  );
  expect(apiFetch).toHaveBeenNthCalledWith(
    2,
    '/v1/workspaces/w%2Fs/recipes/r%2F1/versions?limit=200&cursor=next',
    { signal },
  );
});

it('validates compare data and the requested version IDs', async () => {
  const signal = new AbortController().signal;
  const version = { id: 'a', recipe_id: 'r', number: 1, status: 'draft' };
  const response = {
    a: version,
    b: { ...version, id: 'b' },
    fields: [],
    lines: { hops: { added: [], removed: [], changed: [] } },
    summary: [{ field: 'ibu', a: 1, b: 2 }],
  };
  vi.mocked(apiFetch).mockResolvedValueOnce(response).mockResolvedValueOnce(response);
  await expect(compareVersions('ws', 'a', 'b', signal)).resolves.toEqual(response);
  expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/recipe-versions/a/compare/b', {
    signal,
  });
  await expect(compareVersions('ws', 'a', 'other', signal)).rejects.toThrow();
});

it('rejects malformed version list items', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({
    items: [{ id: 'a', number: '1', status: 'draft' }],
    next_cursor: null,
  });

  await expect(listVersions('ws', 'r', signal)).rejects.toThrow('Invalid recipe version response');
});
