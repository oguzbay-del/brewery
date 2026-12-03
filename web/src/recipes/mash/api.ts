import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type MashProfile = components['schemas']['MashProfile'];
export type MashProfileCreate = components['schemas']['MashProfileCreate'];
export type MashProfileList = components['schemas']['MashProfileList'];
export type MashProfilePatch = components['schemas']['MashProfilePatch'];
export type MashProfileQuery = NonNullable<operations['mash_profiles_list']['parameters']['query']>;
export type MashStep = components['schemas']['MashStep'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/mash-profiles`;
}

function queryString(query: MashProfileQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function listMashProfiles(
  workspaceId: string,
  query: MashProfileQuery = {},
  signal?: AbortSignal,
): Promise<MashProfileList> {
  return apiFetch(`${base(workspaceId)}${queryString(query)}`, { signal });
}

export function createMashProfile(
  workspaceId: string,
  body: MashProfileCreate,
  idempotencyKey: string,
): Promise<MashProfile> {
  return apiFetch(base(workspaceId), {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function updateMashProfile(
  workspaceId: string,
  profile: Pick<MashProfile, 'id' | 'version'>,
  body: MashProfilePatch,
): Promise<MashProfile> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(profile.id)}`, {
    method: 'PATCH',
    body,
    ifMatch: `"${profile.version}"`,
  });
}

export function deleteMashProfile(
  workspaceId: string,
  profile: Pick<MashProfile, 'id' | 'version'>,
): Promise<void> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(profile.id)}`, {
    method: 'DELETE',
    ifMatch: `"${profile.version}"`,
  });
}
