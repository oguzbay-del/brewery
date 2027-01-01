import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type NewShare = components['schemas']['NewShare'];
type InvitationCreated = components['schemas']['InvitationCreated'];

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
