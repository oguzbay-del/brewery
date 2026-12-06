import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Vessel = components['schemas']['Vessel'];
export type VesselList = components['schemas']['VesselList'];
export type NewVesselTransfer = components['schemas']['NewVesselTransfer'];
export type VesselTransfer = components['schemas']['VesselTransfer'];

/** Lists the vessels of a workspace. */
export function listVessels(workspaceId: string, signal?: AbortSignal): Promise<VesselList> {
  return apiFetch<VesselList>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels`, {
    signal,
  });
}

function newIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  if (cryptoApi?.getRandomValues) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
  }
  throw new Error('Secure UUID generation is unavailable');
}

/** Records a vessel transfer, split or merge into an empty vessel. */
export function createVesselTransfer(
  workspaceId: string,
  vesselId: string,
  body: NewVesselTransfer,
): Promise<VesselTransfer> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels/${encodeURIComponent(
    vesselId,
  )}/transfers`;
  return apiFetch<VesselTransfer>(path, {
    method: 'POST',
    body,
    idempotencyKey: newIdempotencyKey(),
  });
}
