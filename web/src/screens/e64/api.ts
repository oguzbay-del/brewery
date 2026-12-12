import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type InvitationAccepted = components['schemas']['InvitationAccepted'];

export function acceptInvitation(token: string): Promise<InvitationAccepted> {
  return apiFetch('/v1/invitations/accept', { method: 'POST', body: { token } });
}

/** Sets the PIN of the signed-in member on a shared device. The PIN stays in memory. */
export async function setMemberPin(workspaceId: string, pin: string): Promise<void> {
  await apiFetch(`/v1/workspaces/${workspaceId}/me/pin`, {
    method: 'PUT',
    body: { pin },
  });
}
