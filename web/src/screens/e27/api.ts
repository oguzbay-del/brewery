import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { apiErrorFromResponse } from '../../api/errors';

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

/** The update contract is merge-patch with `If-Match`. `apiFetch` forces the JSON type. */
export async function updateFermentationProfile(
  workspaceId: string,
  profileId: string,
  body: FermentationProfilePatch,
  version: number,
): Promise<FermentationProfile> {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}${base(workspaceId)}/${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/merge-patch+json',
      'If-Match': `"${version}"`,
      'X-Request-ID': crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await apiErrorFromResponse(response);
  return (await response.json()) as FermentationProfile;
}
