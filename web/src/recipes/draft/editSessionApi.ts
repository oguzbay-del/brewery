import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type EditSession = components['schemas']['EditSession'];

function path(workspaceId: string, recipeId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/edit-session`;
}

/** `editsession_start`: takes the soft lock. 409 when another user holds it. */
export function startEditSession(
  workspaceId: string,
  recipeId: string,
  takeOver: boolean,
): Promise<EditSession> {
  return apiFetch(path(workspaceId, recipeId), {
    method: 'POST',
    body: takeOver ? { take_over: true } : {},
  });
}

/** `editsession_extend`: the heartbeat. */
export function extendEditSession(workspaceId: string, recipeId: string): Promise<EditSession> {
  return apiFetch(path(workspaceId, recipeId), { method: 'PUT' });
}

/** `editsession_release`: safe to repeat. */
export function releaseEditSession(workspaceId: string, recipeId: string): Promise<void> {
  return apiFetch(path(workspaceId, recipeId), { method: 'DELETE' });
}
