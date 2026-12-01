import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type WaterProfile = components['schemas']['WaterProfile'];
export type WaterProfileCreate = components['schemas']['WaterProfileCreate'];
export type WaterProfilePatch = components['schemas']['WaterProfilePatch'];
export type WaterProfileList = components['schemas']['WaterProfileList'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/water-profiles`;
}

export function listWaterProfiles(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<WaterProfileList> {
  return apiFetch(`${base(workspaceId)}`, { signal });
}

export function createWaterProfile(
  workspaceId: string,
  body: WaterProfileCreate,
): Promise<WaterProfile> {
  return apiFetch(`${base(workspaceId)}`, {
    method: 'POST',
    body,
    idempotencyKey: crypto.randomUUID(),
  });
}

export function updateWaterProfile(
  workspaceId: string,
  profileId: string,
  body: WaterProfilePatch,
  version: number,
): Promise<WaterProfile> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    body,
    ifMatch: `"${version}"`,
  });
}
