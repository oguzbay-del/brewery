import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../api/client';
import { getBatch, getBatchSummary, listBatches } from './api';

afterEach(() => vi.clearAllMocks());

describe('batches api', () => {
  it('lists batches without query parameters', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await expect(listBatches('ws-1')).resolves.toEqual({ items: [], next_cursor: null });
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/batches', { signal: undefined });
  });

  it('adds stage and search query parameters', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listBatches('ws 1', { stage: 'brewing', q: 'IPA', cursor: 'next' });
    const [url, options] = vi.mocked(apiFetch).mock.calls[0] as [string, object];
    expect(url.startsWith('/v1/workspaces/ws%201/batches?')).toBe(true);
    expect(url).toContain('stage=brewing');
    expect(url).toContain('q=IPA');
    expect(url).toContain('cursor=next');
    expect(options).toEqual({ signal: undefined });
  });

  it('encodes batch ids', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'batch 1' });
    await getBatch('ws-1', 'batch 1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/batches/batch%201', {
      signal: undefined,
    });
  });

  it('gets a batch summary', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ steps: { done: 1, total: 7, items: [] } });
    await expect(getBatchSummary('ws-1', 'batch-1')).resolves.toEqual({
      steps: { done: 1, total: 7, items: [] },
    });
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/batches/batch-1/summary', {
      signal: undefined,
    });
  });

  it('passes an abort signal', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    const controller = new AbortController();
    await listBatches('ws-1', {}, controller.signal);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/batches', {
      signal: controller.signal,
    });
  });

  it('encodes all list query options and passes the detail signals', async () => {
    const controller = new AbortController();
    await listBatches(
      'w/s',
      { recipeId: 'recipe/1', cursor: 'a+b', limit: 25, sort: '-id' },
      controller.signal,
    );
    expect(apiFetch).toHaveBeenLastCalledWith(
      '/v1/workspaces/w%2Fs/batches?recipe_id=recipe%2F1&cursor=a%2Bb&limit=25&sort=-id',
      { signal: controller.signal },
    );
    await getBatch('w/s', 'b/1', controller.signal);
    expect(apiFetch).toHaveBeenLastCalledWith('/v1/workspaces/w%2Fs/batches/b%2F1', {
      signal: controller.signal,
    });
    await getBatchSummary('w/s', 'b/1', controller.signal);
    expect(apiFetch).toHaveBeenLastCalledWith('/v1/workspaces/w%2Fs/batches/b%2F1/summary', {
      signal: controller.signal,
    });
  });
});
