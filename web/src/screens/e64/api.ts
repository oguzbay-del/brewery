import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type InvitationAccepted = components['schemas']['InvitationAccepted'];

export function acceptInvitation(token: string): Promise<InvitationAccepted> {
  return apiFetch('/v1/invitations/accept', { method: 'POST', body: { token } });
}
