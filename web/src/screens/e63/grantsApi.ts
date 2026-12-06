import { apiFetch } from '../../api/client';

/**
 * One row of the support access history. A row is either a grant or an
 * operation that the support team did in the workspace.
 */
export interface SupportAccessHistoryEntry {
  /** Record id. */
  id: string;
  /** "grant" for a grant, "operation" for an operation. */
  kind: 'grant' | 'operation';
  /** User or support account that caused the row. */
  actor: string;
  /** Creation time (ISO 8601). */
  created_at: string;
  /** End of the grant (ISO 8601). Null for an operation or an open grant. */
  expires_at: string | null;
  /** Revoke time (ISO 8601). Null when the grant is open. */
  revoked_at: string | null;
}

/** The access history of the workspace: grants and support operations. */
export interface SupportAccessHistory {
  entries: SupportAccessHistoryEntry[];
}

/** Request body for a new support grant. */
export interface SupportGrantCreate {
  /** How long the grant stays open, in hours. */
  duration_hours: number;
}

/** A support grant. */
export interface SupportGrant {
  id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

function workspacePath(workspaceId: string, suffix: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}${suffix}`;
}

/** Lists the grants and the operations of the support team in the workspace. */
export function listSupportAccessHistory(workspaceId: string): Promise<SupportAccessHistory> {
  return apiFetch<SupportAccessHistory>(workspacePath(workspaceId, '/support/access-history'));
}

/** Gives support access to the content of the workspace. */
export function createSupportGrant(
  workspaceId: string,
  body: SupportGrantCreate,
  idempotencyKey: string,
): Promise<SupportGrant> {
  return apiFetch<SupportGrant>(workspacePath(workspaceId, '/support/grants'), {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

/** Revokes a grant. The access stops at once. */
export function revokeSupportGrant(workspaceId: string, grantId: string): Promise<void> {
  return apiFetch<void>(
    workspacePath(workspaceId, `/support/grants/${encodeURIComponent(grantId)}`),
    { method: 'DELETE' },
  );
}
