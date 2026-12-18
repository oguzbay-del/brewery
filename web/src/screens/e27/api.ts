import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type FermentationProfile = components['schemas']['FermentationProfile'];
export type FermentationProfileCreate = components['schemas']['FermentationProfileCreate'];
export type FermentationProfilePatch = components['schemas']['FermentationProfilePatch'];
export type FermentationStep = components['schemas']['FermentationStep'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/fermentation-profiles`;
}

export function getFermentationProfile(
  workspaceId: string,
  profileId: string,
  signal?: AbortSignal,
): Promise<FermentationProfile> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(profileId)}`, { signal });
}

export function createFermentationProfile(
  workspaceId: string,
  body: FermentationProfileCreate,
  idempotencyKey: string,
): Promise<FermentationProfile> {
  return apiFetch(base(workspaceId), { method: 'POST', body, idempotencyKey });
}

/** The update contract is merge-patch with `If-Match`. */
export function updateFermentationProfile(
  workspaceId: string,
  profileId: string,
  body: FermentationProfilePatch,
  version: number,
): Promise<FermentationProfile> {
  return apiFetch<FermentationProfile>(`${base(workspaceId)}/${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    body,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${version}"`,
  });
}
