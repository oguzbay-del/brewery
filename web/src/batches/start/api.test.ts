import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBatch, listVersions } from './api';

const client = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => client);

beforeEach(() => client.apiFetch.mockReset());

describe('batch start API', () => {
  it('encodes the IDs and validates the version list', async () => {
    const controller = new AbortController();
    client.apiFetch.mockResolvedValueOnce({
      items: [{ id: 'v', number: 1, status: 'approved' }],
      next_cursor: null,
    });
    await expect(listVersions('workspace/a', 'recipe/b', controller.signal)).resolves.toEqual([
      { id: 'v', number: 1, status: 'approved' },
    ]);
    expect(client.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%2Fa/recipes/recipe%2Fb/versions',
      { signal: controller.signal },
    );
    client.apiFetch.mockResolvedValueOnce({ items: [{ id: 'v' }] });
    await expect(listVersions('w', 'r', controller.signal)).rejects.toThrow();
  });

  it('sends the batch body and idempotency key', async () => {
    const body = { recipe_version_id: 'version' };
    client.apiFetch.mockResolvedValueOnce({ id: 'batch' });
    await createBatch('workspace/a', body, 'key');
    expect(client.apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace%2Fa/batches', {
      method: 'POST',
      body,
      idempotencyKey: 'key',
    });

    it('rejects an unexpected cursor instead of presenting an incomplete version list', async () => {
      const signal = new AbortController().signal;
      client.apiFetch.mockResolvedValueOnce({
        items: [{ id: 'draft', number: 2, status: 'draft' }],
        next_cursor: 'page-2',
      });
      await expect(listVersions('w', 'r', signal)).rejects.toThrow();
      expect(client.apiFetch).toHaveBeenCalledTimes(1);
    });
  });
});
