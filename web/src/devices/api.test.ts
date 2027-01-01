import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import { createDevice, deleteDevice, listDevices, rotateDeviceKey, updateDevice } from './api';

afterEach(() => vi.clearAllMocks());

describe('devices api', () => {
  it('lists devices with encoded workspace', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listDevices('ws 1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/devices', { signal: undefined });
  });

  it('passes an abort signal', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    const controller = new AbortController();
    await listDevices('ws-1', controller.signal);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/devices', {
      signal: controller.signal,
    });
  });

  it('creates a device with idempotency', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      id: 'd-1',
      ingest_key: 'secret',
      ingest_path: '/ingest',
    });
    await createDevice('ws-1', { name: 'Tank one', kind: 'ispindel' });
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/devices',
      expect.objectContaining({ method: 'POST', idempotencyKey: expect.any(String) }),
    );
  });

  it('updates a device with If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'd-1' });
    await updateDevice('ws-1', 'd 1', { name: 'Tank 2' }, 4);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/devices/d%201',
      expect.objectContaining({
        method: 'PATCH',
        // The server refuses `application/json` for a merge patch (415).
        contentType: 'application/merge-patch+json',
        ifMatch: '"4"',
        body: { name: 'Tank 2' },
      }),
    );
  });

  it('deletes a device with If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await deleteDevice('ws-1', 'd/1', 3);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/devices/d%2F1',
      expect.objectContaining({ method: 'DELETE', ifMatch: '"3"' }),
    );
  });

  it('rotates a key with If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      id: 'd-1',
      ingest_key: 'new-secret',
      ingest_path: '/ingest',
    });
    await rotateDeviceKey('ws-1', 'd-1', 2);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/devices/d-1/rotate-key',
      expect.objectContaining({ method: 'POST', ifMatch: '"2"' }),
    );
  });
});
