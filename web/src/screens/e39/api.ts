import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type Vessel = components['schemas']['Vessel'];
export type VesselList = components['schemas']['VesselList'];
export type NewVesselTransfer = components['schemas']['NewVesselTransfer'];
export type VesselTransfer = components['schemas']['VesselTransfer'];

/** Lists the vessels of a workspace. */
export function listVessels(
  workspaceId: string,
  signal?: AbortSignal,
  cursor?: string,
): Promise<VesselList> {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  return apiFetch<VesselList>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels${query}`, {
    signal,
  });
}

/** Records a vessel transfer, split or merge into an empty vessel. */
export function createVesselTransfer(
  workspaceId: string,
  vesselId: string,
  body: NewVesselTransfer,
  { idempotencyKey = newUuid(), signal }: { idempotencyKey?: string; signal?: AbortSignal } = {},
): Promise<VesselTransfer> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels/${encodeURIComponent(
    vesselId,
  )}/transfers`;
  return apiFetch<VesselTransfer>(path, {
    method: 'POST',
    body,
    idempotencyKey,
    signal,
  });
}
