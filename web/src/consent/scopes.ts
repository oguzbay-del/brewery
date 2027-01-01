import type { ConsentRequestView, ConsentWorkspace } from './api';

export const COSTS_SCOPE = 'costs:read';

/** Scopes with a text in the catalog (ADR-0015 rule 4). Other scopes show their own name. */
const KNOWN_SCOPES = new Set([
  'recipes:read',
  'batches:read',
  'stock:read',
  'calc',
  'recipes:draft',
  'measurements:write',
  'shopping:write',
  'sales:read',
  'finished_stock:read',
  'purchasing:read',
  'planning:read',
  'sales:draft',
  'purchasing:draft',
  'planning:draft',
  COSTS_SCOPE,
]);

export function scopeTextKey(scope: string): string | null {
  return KNOWN_SCOPES.has(scope) ? `ui.consent.scope_${scope.replace(':', '_')}` : null;
}

/** The requested scopes that the client does not have in this workspace yet. */
export function newScopes(view: ConsentRequestView, workspace: ConsentWorkspace | null) {
  return view.requested_scopes.filter((item) => !workspace?.granted_scopes.includes(item.scope));
}

/** Read scopes start checked. Write scopes and the cost scope need a click of the user. */
export function defaultScopes(
  view: ConsentRequestView,
  workspace: ConsentWorkspace | null,
): Set<string> {
  return new Set(
    newScopes(view, workspace)
      .filter((item) => !item.write && item.scope !== COSTS_SCOPE)
      .map((item) => item.scope)
      .filter((scope) => workspace?.allowed_scopes.includes(scope)),
  );
}

/**
 * The scopes to send. Normally the new and checked scopes. When the client already has every
 * requested scope here, the allowed ones are sent again so that it can connect again.
 */
export function scopesToSend(
  view: ConsentRequestView,
  workspace: ConsentWorkspace,
  checked: ReadonlySet<string>,
): string[] {
  const fresh = newScopes(view, workspace);
  const allowed = (scope: string) => workspace.allowed_scopes.includes(scope);
  if (fresh.length === 0) {
    return view.requested_scopes.map((item) => item.scope).filter(allowed);
  }
  return fresh.map((item) => item.scope).filter((scope) => checked.has(scope) && allowed(scope));
}
