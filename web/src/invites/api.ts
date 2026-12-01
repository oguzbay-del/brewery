import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type AcceptedInvitation = components['schemas']['InvitationAccepted'];

export function acceptInvitation(token: string): Promise<AcceptedInvitation> {
  return apiFetch('/v1/invitations/accept', {
    body: { token },
  });
}
