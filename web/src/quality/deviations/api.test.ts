import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../../api/client';
import { listActualAmounts } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

describe('listActualAmounts', () => {
  beforeEach(() => vi.clearAllMocks());

  it('encodes identifiers and sends pagination', async () => {
    vi.mocked(client.apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    const controller = new AbortController();

    await listActualAmounts('workspace/id', 'batch/id', 'next/id', controller.signal);

    expect(client.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%2Fid/batches/batch%2Fid/actuals?limit=100&cursor=next%2Fid',
      { signal: controller.signal },
    );
  });

  it('omits a cursor on the first page', async () => {
    vi.mocked(client.apiFetch).mockResolvedValue({ items: [], next_cursor: null });

    await listActualAmounts('workspace', 'batch', null);

    expect(client.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace/batches/batch/actuals?limit=100',
      { signal: undefined },
    );
  });
});
