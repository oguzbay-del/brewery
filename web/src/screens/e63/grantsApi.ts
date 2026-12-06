import { apiFetch } from '../../api/client';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';

/**
 * Request body for a new support grant. `hours` is how long the grant stays
 * open.
 *
 * The shapes of this module come only from the OpenAPI contract. Do not write
 * a grant, a request body or an access history shape in this file.
 */
export type NewGrant = components['schemas']['NewGrant'];

/** A support grant. The caller needs the `support.grant` permission. */
export type Grant = components['schemas']['Grant'];

/** The access history of the workspace: grants and support actions. */
export type AccessHistory = components['schemas']['AccessHistory'];

/** @deprecated Use `NewGrant`. */
export type SupportGrantCreate = NewGrant;

/** @deprecated Use `Grant`. */
export type SupportGrant = Grant;

/** @deprecated Use `AccessHistory`. */
export type SupportAccessHistory = AccessHistory;

function workspacePath(workspaceId: string, suffix: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}${suffix}`;
}

/** Lists the grants and the operations of the support team in the workspace. */
export function listSupportAccessHistory(workspaceId: string): Promise<AccessHistory> {
  return apiFetch<AccessHistory>(workspacePath(workspaceId, '/support/access-history'));
}

/**
 * Gives support access to the content of the workspace. The server returns
 * `428` when the `Idempotency-Key` header is absent.
 */
export function createSupportGrant(
  workspaceId: string,
  body: NewGrant,
  idempotencyKey: string,
): Promise<Grant> {
  return apiFetch<Grant>(workspacePath(workspaceId, '/support/grants'), {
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
