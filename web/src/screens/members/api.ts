import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError, isForbidden, StaleVersionError } from '../../api/errors';
import type { Member, Role } from '../web-06/api';

export type { Member, Role } from '../web-06/api';
export { listMembers, listRoles } from '../web-06/api';

type Schemas = components['schemas'];
export type NewRole = Schemas['NewRole'];
export type RolePatch = Schemas['RolePatch'];

function url(workspaceId: string, ...parts: string[]): string {
  return ['/v1/workspaces', workspaceId, ...parts]
    .map((part, index) => (index === 0 ? part : encodeURIComponent(part)))
    .join('/');
}

function mergePatch<T>(target: string, body: object, version: number): Promise<T> {
  return apiFetch(target, {
    method: 'PATCH',
    body,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${version}"`,
  });
}

export function setMemberStatus(ws: string, member: Member, status: 'active' | 'disabled') {
  return mergePatch<Member>(url(ws, 'members', member.id), { status }, member.version);
}

export function removeMember(ws: string, memberId: string): Promise<void> {
  return apiFetch(url(ws, 'members', memberId), { method: 'DELETE' });
}

/** Gives a role for the whole workspace. */
export function giveRole(
  ws: string,
  memberId: string,
  roleId: string,
  idempotencyKey: string,
): Promise<Schemas['AssignmentResponse']> {
  return apiFetch(url(ws, 'members', memberId, 'assignments'), {
    method: 'POST',
    body: { role_id: roleId },
    idempotencyKey,
  });
}

export function takeRole(ws: string, memberId: string, assignmentId: string): Promise<void> {
  return apiFetch(url(ws, 'members', memberId, 'assignments', assignmentId), { method: 'DELETE' });
}

export function createRole(ws: string, body: NewRole, idempotencyKey: string): Promise<Role> {
  return apiFetch(url(ws, 'roles'), { method: 'POST', body, idempotencyKey });
}

export function updateRole(ws: string, role: Role, body: RolePatch): Promise<Role> {
  return mergePatch<Role>(url(ws, 'roles', role.id), body, role.version);
}

export function deleteRole(ws: string, role: Role): Promise<void> {
  return apiFetch(url(ws, 'roles', role.id), {
    method: 'DELETE',
    ifMatch: `"${role.version}"`,
  });
}

const ISSUE_TEXT: Record<string, string> = {
  passkey_enrollment_required: 'ui.members.verify_enroll',
  reauthentication_required: 'ui.members.verify_sign_in',
  last_admin: 'ui.members.error_last_admin',
  self_lockout: 'ui.members.error_self',
  already_assigned: 'ui.members.error_assigned',
  role_in_use: 'ui.members.error_role_in_use',
  name_taken: 'ui.members.error_name_taken',
};

/** True when a passkey check lets the same change go on. */
export function needsPasskey(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.code === 'step_up_required' &&
    !error.errors.some((issue) => ISSUE_TEXT[issue.code])
  );
}

/** The text key of a failed change. */
export function memberErrorKey(error: unknown): string {
  if (error instanceof StaleVersionError) return 'ui.members.stale';
  if (!(error instanceof ApiError)) return 'ui.members.error_other';
  for (const issue of error.errors) {
    const key = ISSUE_TEXT[issue.code];
    if (key) return key;
  }
  if (needsPasskey(error)) return 'ui.members.verify_title';
  return isForbidden(error) ? 'ui.members.error_denied' : 'ui.members.error_other';
}
