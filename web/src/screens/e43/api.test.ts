import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getBatchDeviations, type BatchDeviationList } from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);

/** Builds a schema-checked deviation list with one legacy record that has null values. */
function deviationList(): BatchDeviationList {
  return {
    items: [
      {
        id: '1',
        kind: 'other',
        status: 'open',
        note: 'Mash temperature was low',
        opened_at: '2026-12-06T10:00:00Z',
      },
      {
        id: '2',
        kind: 'other',
        status: 'open',
        note: null,
        opened_at: '2026-12-06T10:05:00Z',
      },
    ],
  };
}

afterEach(() => {
  apiFetchMock.mockReset();
});

describe('getBatchDeviations', () => {
  it('encodes the workspace and batch IDs and returns the exact response', async () => {
    const response = deviationList();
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

  it('returns the null legacy value without a change', async () => {
    const response = deviationList();
    apiFetchMock.mockResolvedValueOnce(response);

    const result = await getBatchDeviations('ws', 'batch');

    expect(result.items[1]?.note).toBeNull();
    expect(result.items[1]?.opened_at).toBe('2026-12-06T10:05:00Z');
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
