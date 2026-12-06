import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Vessel = components['schemas']['Vessel'];
export type VesselList = components['schemas']['VesselList'];

/** Lists the vessels of a workspace. */
export function listVessels(workspaceId: string, signal?: AbortSignal): Promise<VesselList> {
  return apiFetch<VesselList>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels`, {
    signal,
  });
}
