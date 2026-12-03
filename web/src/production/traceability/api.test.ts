import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../../api/client';
import { listRecallContainers } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

describe('listRecallContainers', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the exact lot recall contract', async () => {
    vi.mocked(client.apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    const controller = new AbortController();

    await listRecallContainers('workspace/id', 'lot/id', 'next/id', controller.signal);

    expect(client.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%2Fid/recall/lots/lot%2Fid/containers?limit=100&cursor=next%2Fid',
      { signal: controller.signal },
    );
  });
});
