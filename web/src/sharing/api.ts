import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type NewShare = components['schemas']['NewShare'];
type InvitationCreated = components['schemas']['InvitationCreated'];
export type Share = components['schemas']['Share'];
type ShareList = components['schemas']['ShareList'];

/** `shares_create`: invites a friend to one recipe or batch of a Home workspace. */
export function createShare(
  workspaceId: string,
  body: NewShare,
  idempotencyKey: string,
): Promise<InvitationCreated> {
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/shares`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

/** `shares_list`: the accepted shares and open share invitations of a Home workspace. */
export async function listShares(workspaceId: string, signal?: AbortSignal): Promise<Share[]> {
  const list = await apiFetch<ShareList>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/shares`,
    { signal },
  );
  return list.items;
}

/** `shares_delete`: ends a share or revokes an open share invitation. */
export function removeShare(workspaceId: string, shareId: string): Promise<void> {
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/shares/${encodeURIComponent(shareId)}`,
    { method: 'DELETE' },
  );
}
