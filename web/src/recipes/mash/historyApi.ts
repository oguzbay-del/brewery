import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import type { MashProfile } from './api';

export type MashHistoryEntry = components['schemas']['ChangeHistoryEntry'];
export type MashHistoryList = components['schemas']['ChangeHistoryList'];

function base(workspaceId: string, profileId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/mash-profiles/${encodeURIComponent(profileId)}/history`;
}

export function listMashHistory(
  workspaceId: string,
  profileId: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<MashHistoryList> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiFetch(`${base(workspaceId, profileId)}${query}`, { signal });
}

/** Writes the values of a history row back to the profile. The server makes a new version. */
export function restoreMashProfile(
  workspaceId: string,
  profileId: string,
  historyId: string,
): Promise<MashProfile> {
  return apiFetch(`${base(workspaceId, profileId)}/${encodeURIComponent(historyId)}/restore`, {
    method: 'POST',
  });
}
