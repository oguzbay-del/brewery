import { apiFetch } from '../../api/client';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';

export type FermentationProfile = components['schemas']['FermentationProfile'];
export type FermentationProfileCreate = components['schemas']['FermentationProfileCreate'];
export type FermentationProfilePatch = components['schemas']['FermentationProfilePatch'];
export type FermentationStep = components['schemas']['FermentationStep'];

type FermentationProfileList = components['schemas']['FermentationProfileList'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/fermentation-profiles`;
}

export function listFermentationProfiles(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<FermentationProfileList> {
  return apiFetch(base(workspaceId), { signal });
}

export function createFermentationProfile(
  workspaceId: string,
  body: FermentationProfileCreate,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<FermentationProfile> {
  return apiFetch(base(workspaceId), {
    method: 'POST',
    body,
    idempotencyKey,
    signal,
  });
}

export function updateFermentationProfile(
  workspaceId: string,
  profileId: string,
  body: FermentationProfilePatch,
  version: number,
  signal?: AbortSignal,
): Promise<FermentationProfile> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    body,
    ifMatch: `"${version}"`,
    signal,
  });
}
