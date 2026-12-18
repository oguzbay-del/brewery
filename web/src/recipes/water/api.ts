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
  cursor?: string | null,
): Promise<WaterProfileList> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return apiFetch(`${base(workspaceId)}${suffix}`, { signal });
}

export function createWaterProfile(
  workspaceId: string,
  body: WaterProfileCreate,
  idempotencyKey: string,
): Promise<WaterProfile> {
  return apiFetch(`${base(workspaceId)}`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function updateWaterProfile(
  workspaceId: string,
  profileId: string,
  body: WaterProfilePatch,
  version: number,
): Promise<WaterProfile> {
  return apiFetch<WaterProfile>(`${base(workspaceId)}/${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    body,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${version}"`,
  });
}
