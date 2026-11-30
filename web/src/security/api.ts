import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type SessionItem = components['schemas']['SessionItem'];
export type IdentitySummary = components['schemas']['IdentitySummary'];
export type PasskeySummary = components['schemas']['PasskeySummary'];

export function listSessions(): Promise<{ items: SessionItem[]; next_cursor: string | null }> {
  return apiFetch('/v1/me/sessions');
}

export function revokeSession(sessionId: string): Promise<void> {
  return apiFetch(`/v1/me/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
}

export function listIdentities(): Promise<{
  items: IdentitySummary[];
  next_cursor: string | null;
}> {
  return apiFetch('/v1/me/identities');
}

export function unlinkIdentity(identityId: string): Promise<void> {
  return apiFetch(`/v1/me/identities/${encodeURIComponent(identityId)}`, { method: 'DELETE' });
}

export function listPasskeys(): Promise<{ items: PasskeySummary[]; next_cursor: string | null }> {
  return apiFetch('/v1/me/passkeys');
}

export function deletePasskey(passkeyId: string): Promise<void> {
  return apiFetch(`/v1/me/passkeys/${encodeURIComponent(passkeyId)}`, { method: 'DELETE' });
}
