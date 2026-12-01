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
