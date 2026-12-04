import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type AcceptedInvitation = components['schemas']['InvitationAccepted'];
export type PinSet = components['schemas']['PinSet'];

export function acceptInvitation(token: string): Promise<AcceptedInvitation> {
  return apiFetch('/v1/invitations/accept', {
    body: { token },
  });
}

export function setMemberPin(workspaceId: string, request: PinSet): Promise<void> {
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/me/pin`, {
    method: 'PUT',
    body: request,
  });
}
