import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getBatchDeviations } from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
  apiFetchMock.mockReset();
});

describe('getBatchDeviations', () => {
  it('encodes the workspace and batch IDs and returns the exact response', async () => {
    const item = { id: '1', status: 'open', note: null, resolution: null };
    const response = { items: [item] };
    apiFetchMock.mockResolvedValueOnce(response);

    const result = await getBatchDeviations('ws 1', 'batch/2');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/batches/batch%2F2/deviations',
      { signal: undefined },
    );
    expect(result).toBe(response);
    expect(result).toEqual(response);
  });

  it('adds the status filter to the query string when present', async () => {
    apiFetchMock.mockResolvedValueOnce({ items: [] });

    await getBatchDeviations('ws', 'batch', { status: 'open' });

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws/batches/batch/deviations?status=open',
      { signal: undefined },
    );
  });

  it('forwards the AbortSignal to apiFetch', async () => {
    apiFetchMock.mockResolvedValueOnce({ items: [] });
    const controller = new AbortController();

    await getBatchDeviations('ws', 'batch', undefined, controller.signal);

    const lastCall = apiFetchMock.mock.calls.at(-1);
    expect(lastCall).toBeDefined();
    expect(lastCall?.[1]?.signal).toBe(controller.signal);
  });

  it('propagates API errors such as 403', async () => {
    const error = new Error('HTTP 403 (forbidden)');
    apiFetchMock.mockRejectedValueOnce(error);

    await expect(getBatchDeviations('ws', 'batch')).rejects.toBe(error);
  });
});
