import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Device = components['schemas']['Device'];
export type DeviceWithKey = components['schemas']['DeviceWithKey'];
export type NewDevice = components['schemas']['NewDevice'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listDevices(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<{ items: Device[]; next_cursor: string | null }> {
  return apiFetch(`${base(workspaceId)}/devices`, { signal });
}

export function createDevice(workspaceId: string, body: NewDevice): Promise<DeviceWithKey> {
  return apiFetch(`${base(workspaceId)}/devices`, {
    method: 'POST',
    body,
    idempotencyKey: crypto.randomUUID(),
  });
}

export function updateDevice(
  workspaceId: string,
  deviceId: string,
  body: Record<string, unknown>,
  version: number,
): Promise<Device> {
  return apiFetch(`${base(workspaceId)}/devices/${encodeURIComponent(deviceId)}`, {
    method: 'PATCH',
    contentType: 'application/merge-patch+json',
    body,
    ifMatch: `"${version}"`,
  });
}

export function deleteDevice(
  workspaceId: string,
  deviceId: string,
  version: number,
): Promise<void> {
  return apiFetch(`${base(workspaceId)}/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
    ifMatch: `"${version}"`,
  });
}

export function rotateDeviceKey(
  workspaceId: string,
  deviceId: string,
  version: number,
): Promise<DeviceWithKey> {
  return apiFetch(`${base(workspaceId)}/devices/${encodeURIComponent(deviceId)}/rotate-key`, {
    method: 'POST',
    body: {},
    ifMatch: `"${version}"`,
  });
}
