import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type AcceptedInvitation = components['schemas']['InvitationAccepted'];
export type PinSet = components['schemas']['PinSet'];
export type InvitationPreview = components['schemas']['InvitationPreview'];

/**
 * `invitations_preview`: the workspace name, role, expiry and status of an invitation.
 * The token is the credential, so the call needs no sign-in.
 */
export function previewInvitation(token: string, signal?: AbortSignal): Promise<InvitationPreview> {
  return apiFetch('/v1/invitations/preview', { method: 'POST', body: { token }, signal });
}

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
