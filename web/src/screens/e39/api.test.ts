import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
  newUuid: () => 'uuid-1',
}));

import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { createVesselTransfer, listVessels } from './api';
import type { NewVesselTransfer, VesselTransfer } from './api';

const apiFetchMock = vi.mocked(apiFetch);

const transferResult: VesselTransfer = {
  loss_l: 0,
  source: { remaining_volume_l: 5, vessel_id: 'src-1' },
  target: { batch_ids: ['batch-1'], vessel_id: 'dst-1', volume_l: 10 },
  transfer_id: 'transfer-1',
};

const transferBody: NewVesselTransfer = {
  kind: 'transfer',
  occurred_at: '2026-01-10T09:00:00Z',
  target_vessel_id: 'dst-1',
  volume_l: 10,
};

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('listVessels', () => {
  it('passes the AbortSignal', async () => {
    const controller = new AbortController();
    apiFetchMock.mockResolvedValueOnce({ items: [], next_cursor: null });

    await listVessels('ws-1', controller.signal);

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/vessels',
      expect.objectContaining({ signal: controller.signal }),
    );
  });
});

describe('createVesselTransfer', () => {
  it('posts to the encoded vessel path', async () => {
    apiFetchMock.mockResolvedValueOnce(transferResult);

    await createVesselTransfer('ws 1', 'v/1', transferBody);

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/vessels/v%2F1/transfers',
      expect.objectContaining({ method: 'POST', body: transferBody }),
    );
  });

  it('sends an Idempotency-Key header', async () => {
    apiFetchMock.mockResolvedValueOnce(transferResult);

    await createVesselTransfer('ws-1', 'v-1', transferBody);

    const options = apiFetchMock.mock.calls[0]?.[1];
    expect(options?.idempotencyKey).toBe('uuid-1');
  });

  it('propagates a 422 ApiError for merge', async () => {
    const error = new ApiError(422, {
      type: '/errors/validation_failed',
      title: 'Validation failed',
      status: 422,
      code: 'validation_failed',
    });
    apiFetchMock.mockRejectedValueOnce(error);

    const promise = createVesselTransfer('ws-1', 'v-1', { ...transferBody, kind: 'merge' });

    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({ status: 422, code: 'validation_failed' });
  });
});

it('encodes a cursor and reuses the explicit key and signal on a retry', async () => {
  const { signal } = new AbortController();
  await listVessels('ws 1', signal, 'a/+?');
  expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws%201/vessels?cursor=a%2F%2B%3F', {
    signal,
  });
  await createVesselTransfer('ws 1', 'v/1', transferBody, { signal, idempotencyKey: 'same-key' });
  expect(apiFetchMock).toHaveBeenLastCalledWith('/v1/workspaces/ws%201/vessels/v%2F1/transfers', {
    method: 'POST',
    body: transferBody,
    idempotencyKey: 'same-key',
    signal,
  });
});
