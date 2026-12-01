import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../../api/client', () => request);

import { createMeasurement, listMeasurements } from './api';

beforeEach(() => request.apiFetch.mockReset());

describe('fermentation measurement API', () => {
  it('lists contract measurements with server pagination and time ordering', async () => {
    const signal = new AbortController().signal;
    request.apiFetch.mockResolvedValue({ items: [], next_cursor: null });

    await listMeasurements(
      'workspace/id',
      'batch/id',
      { kind: 'sg', cursor: 'next/cursor' },
      signal,
    );

    expect(request.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%2Fid/batches/batch%2Fid/measurements?limit=200&sort=measured_at&kind=sg&cursor=next%2Fcursor',
      { signal },
    );
  });

  it('posts the stable measurement ID in the contract request body', async () => {
    const signal = new AbortController().signal;
    const measurement = {
      id: 'measurement-1',
      kind: 'sg',
      value: 1.024,
      measured_at: '2026-11-30T12:00:00.000Z',
      source: 'manual',
    };
    request.apiFetch.mockResolvedValue({});

    await createMeasurement('workspace-1', 'batch-1', measurement, signal);

    expect(request.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/batches/batch-1/measurements',
      { method: 'POST', body: { items: [measurement] }, signal },
    );
  });
});
