import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Invitation = components['schemas']['InvitationResponse'];
export type InvitationCreated = components['schemas']['InvitationCreated'];
export type Role = components['schemas']['RoleResponse'];
export type NewInvitation = components['schemas']['NewInvitation'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseList<T>(value: unknown, valid: (item: unknown) => item is T, name: string): T[] {
  if (!isRecord(value) || !Array.isArray(value.items) || !value.items.every(valid)) {
    throw new TypeError(`Invalid ${name} response`);
  }
  return value.items;
}

function isRole(value: unknown): value is Role {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';
}

function isInvitation(value: unknown): value is Invitation {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.role_id === 'string' &&
    typeof value.created_at === 'string' &&
    typeof value.expires_at === 'string'
  );
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export async function listInvitationScreenData(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<{ roles: Role[]; invitations: Invitation[] }> {
  const [rolesValue, invitationsValue] = await Promise.all([
    apiFetch<unknown>(`${base(workspaceId)}/roles`, { signal }),
    apiFetch<unknown>(`${base(workspaceId)}/invitations`, { signal }),
  ]);
  return {
    roles: parseList(rolesValue, isRole, 'role'),
    invitations: parseList(invitationsValue, isInvitation, 'invitation'),
  };
}

export function createInvitation(
  workspaceId: string,
  body: NewInvitation,
  idempotencyKey: string,
): Promise<InvitationCreated> {
  return apiFetch<InvitationCreated>(`${base(workspaceId)}/invitations`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function revokeInvitation(workspaceId: string, invitationId: string): Promise<void> {
  return apiFetch<void>(`${base(workspaceId)}/invitations/${encodeURIComponent(invitationId)}`, {
    method: 'DELETE',
  });
}
