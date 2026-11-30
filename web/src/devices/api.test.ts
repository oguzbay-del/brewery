import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../api/client';
import {
  createDevice,
  createIdempotencyKey,
  deleteDevice,
  devicePath,
  devicesPath,
  ifMatchFor,
  listDevices,
  rotateDeviceKey,
  updateDevice,
} from './api';
import type { Device } from './api';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

const apiFetchMock = vi.mocked(apiFetch);

type CapturedInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
};

function respond(value: unknown) {
  apiFetchMock.mockResolvedValueOnce(value as never);
}

function firstCall() {
  const call = apiFetchMock.mock.calls[0] as unknown as [string, CapturedInit | undefined];
  return { url: call[0], init: call[1] ?? {} };
}

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('paths', () => {
  it('encodes workspace and device ids', () => {
    expect(devicesPath('ws 1')).toBe('/v1/workspaces/ws%201/devices');
    expect(devicePath('ws 1', 'dev/2')).toBe('/v1/workspaces/ws%201/devices/dev%2F2');
  });
});

describe('listDevices', () => {
  it('reads the workspace devices endpoint and normalises items', async () => {
    respond({ items: [{ id: 'dev-1', name: 'Fermenter 1', kind: 'rapt', version: 2 }] });

    const devices = await listDevices('ws-1');

    expect(firstCall().url).toBe('/v1/workspaces/ws-1/devices');
    expect(firstCall().init.method).toBe('GET');
    expect(devices).toEqual<Device[]>([
      {
        id: 'dev-1',
        workspaceId: 'ws-1',
        name: 'Fermenter 1',
        kind: 'rapt',
        etag: null,
        version: 2,
        createdAt: null,
        updatedAt: null,
        lastSeenAt: null,
      },
    ]);
  });

  it('accepts a bare array response', async () => {
    respond([{ id: 'dev-2', name: 'Spindel', type: 'ispindel', last_seen_at: '2024-05-01' }]);

    const devices = await listDevices('ws-1');

    expect(devices).toHaveLength(1);
    expect(devices[0].kind).toBe('ispindel');
    expect(devices[0].lastSeenAt).toBe('2024-05-01');
  });

  it('passes the abort signal through to the client', async () => {
    respond([]);
    const controller = new AbortController();

    await listDevices('ws-1', { signal: controller.signal });

    expect(firstCall().init.signal).toBe(controller.signal);
  });
});

describe('createDevice', () => {
  it('posts the body with an idempotency key and returns the one-time key', async () => {
    respond({ device: { id: 'dev-3', name: 'Rapt' }, key: 'secret-key-1' });

    const created = await createDevice('ws-1', { name: 'Rapt', kind: 'rapt' });

    const { url, init } = firstCall();
    expect(url).toBe('/v1/workspaces/ws-1/devices');
    expect(init.method).toBe('POST');
    expect(init.body).toEqual({ name: 'Rapt', kind: 'rapt' });
    expect(init.headers?.['Idempotency-Key']).toBeTruthy();
    expect(created).toEqual({ key: 'secret-key-1', deviceId: 'dev-3', deviceName: 'Rapt' });
  });

  it('uses a caller supplied idempotency key', async () => {
    respond({ key: 'secret-key-2' });

    await createDevice('ws-1', { name: 'A', kind: 'ispindel' }, { idempotencyKey: 'idem-fixed' });

    expect(firstCall().init.headers?.['Idempotency-Key']).toBe('idem-fixed');
    expect(firstCall().init.headers?.['If-Match']).toBeUndefined();
  });

  it('fails when the response carries no device key', async () => {
    respond({ device: { id: 'dev-3', name: 'Rapt' } });

    await expect(createDevice('ws-1', { name: 'Rapt', kind: 'rapt' })).rejects.toThrow(
      /device key/i,
    );
  });
});

describe('updateDevice', () => {
  it('patches the device with If-Match', async () => {
    respond({ id: 'dev-1', name: 'Renamed', kind: 'ispindel', version: 5 });

    const updated = await updateDevice('ws-1', 'dev-1', { name: 'Renamed' }, { ifMatch: 'etag-1' });

    const { url, init } = firstCall();
    expect(url).toBe('/v1/workspaces/ws-1/devices/dev-1');
    expect(init.method).toBe('PATCH');
    expect(init.body).toEqual({ name: 'Renamed' });
    expect(init.headers?.['If-Match']).toBe('etag-1');
    expect(init.headers?.['Idempotency-Key']).toBeTruthy();
    expect(updated.version).toBe(5);
  });
});

describe('deleteDevice', () => {
  it('deletes with If-Match and returns void', async () => {
    respond(undefined);

    await deleteDevice('ws-1', 'dev-1', { ifMatch: 'etag-1' });

    const { url, init } = firstCall();
    expect(url).toBe('/v1/workspaces/ws-1/devices/dev-1');
    expect(init.method).toBe('DELETE');
    expect(init.headers?.['If-Match']).toBe('etag-1');
  });
});

describe('rotateDeviceKey', () => {
  it('posts to the rotate-key endpoint and returns the one-time key', async () => {
    respond({ data: { key: 'rotated-key', device: { id: 'dev-1', name: 'Fermenter 1' } } });

    const rotated = await rotateDeviceKey('ws-1', 'dev-1', { ifMatch: 'etag-1' });

    const { url, init } = firstCall();
    expect(url).toBe('/v1/workspaces/ws-1/devices/dev-1/rotate-key');
    expect(init.method).toBe('POST');
    expect(init.headers?.['If-Match']).toBe('etag-1');
    expect(rotated).toEqual({
      key: 'rotated-key',
      deviceId: 'dev-1',
      deviceName: 'Fermenter 1',
    });
  });
});

describe('helpers', () => {
  it('prefers the etag and falls back to the version for If-Match', () => {
    expect(ifMatchFor({ etag: 'etag-1', version: 4 })).toBe('etag-1');
    expect(ifMatchFor({ etag: null, version: 4 })).toBe('4');
    expect(ifMatchFor({ etag: null, version: null })).toBeUndefined();
  });

  it('creates distinct idempotency keys', () => {
    const first = createIdempotencyKey();
    const second = createIdempotencyKey();
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
  });
});
