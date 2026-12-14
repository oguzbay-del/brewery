import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import {
  createBatchDeviation,
  getBatchDeviations,
  updateBatchDeviation,
  type BatchDeviation,
  type BatchDeviationList,
  type BatchDeviationPatch,
  type NewBatchDeviation,
} from './api';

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

/** Builds a schema-checked deviation that the server returns after a create or an update. */
function deviation(): BatchDeviation {
  return {
    id: '1',
    kind: 'gravity_miss',
    status: 'resolved',
    note: 'Mash time corrected',
    opened_at: '2026-12-06T10:00:00Z',
    resolved_at: '2026-12-07T09:00:00Z',
  };
}

const newDeviation: NewBatchDeviation = {
  kind: 'gravity_miss',
  note: 'Mash was too short',
  measured_value: 1.046,
};

const deviationPatch: BatchDeviationPatch = {
  status: 'resolved',
  note: 'Mash time corrected',
};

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

describe('createBatchDeviation', () => {
  it('posts the body to the deviation path of the batch', async () => {
    const response = deviation();
    apiFetchMock.mockResolvedValueOnce(response);

    const result = await createBatchDeviation('ws', 'batch', newDeviation);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws/batches/batch/deviations', {
      method: 'POST',
      body: newDeviation,
      signal: undefined,
    });
    expect(result).toBe(response);
  });

  it('encodes the workspace and batch IDs', async () => {
    apiFetchMock.mockResolvedValueOnce(deviation());

    await createBatchDeviation('ws 1', 'batch/2', newDeviation);

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/batches/batch%2F2/deviations',
      { method: 'POST', body: newDeviation, signal: undefined },
    );
  });

  it('forwards the AbortSignal to apiFetch', async () => {
    apiFetchMock.mockResolvedValueOnce(deviation());
    const controller = new AbortController();

    await createBatchDeviation('ws', 'batch', newDeviation, controller.signal);

    const lastCall = apiFetchMock.mock.calls.at(-1);
    expect(lastCall).toBeDefined();
    expect(lastCall?.[1]?.signal).toBe(controller.signal);
  });

  it('propagates API errors such as 422', async () => {
    const error = new Error('HTTP 422 (validation_failed)');
    apiFetchMock.mockRejectedValueOnce(error);

    await expect(createBatchDeviation('ws', 'batch', newDeviation)).rejects.toBe(error);
  });
});

describe('updateBatchDeviation', () => {
  it('patches the deviation of the batch', async () => {
    const response = deviation();
    apiFetchMock.mockResolvedValueOnce(response);

    const result = await updateBatchDeviation('ws', 'batch', 'dev-1', deviationPatch);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws/batches/batch/deviations/dev-1', {
      method: 'PATCH',
      body: deviationPatch,
      signal: undefined,
    });
    expect(result).toBe(response);
    expect(result.status).toBe('resolved');
  });

  it('encodes the workspace, batch and deviation IDs', async () => {
    apiFetchMock.mockResolvedValueOnce(deviation());

    await updateBatchDeviation('ws 1', 'batch/2', 'dev/3', deviationPatch);

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/batches/batch%2F2/deviations/dev%2F3',
      { method: 'PATCH', body: deviationPatch, signal: undefined },
    );
  });

  it('forwards the AbortSignal to apiFetch', async () => {
    apiFetchMock.mockResolvedValueOnce(deviation());
    const controller = new AbortController();

    await updateBatchDeviation('ws', 'batch', 'dev-1', deviationPatch, controller.signal);

    const lastCall = apiFetchMock.mock.calls.at(-1);
    expect(lastCall).toBeDefined();
    expect(lastCall?.[1]?.signal).toBe(controller.signal);
  });

  it('propagates API errors such as 404', async () => {
    const error = new Error('HTTP 404 (not_found)');
    apiFetchMock.mockRejectedValueOnce(error);

    await expect(updateBatchDeviation('ws', 'batch', 'dev-1', deviationPatch)).rejects.toBe(error);
  });
});
