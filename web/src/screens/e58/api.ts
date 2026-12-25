import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type WorkspaceModeView = components['schemas']['WorkspaceModeResponse'];
export type Mode = 'home' | 'business';

function path(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/mode`;
}

/** `workspace_mode_get`: the mode, and the members and shared devices that a change concerns. */
export function getWorkspaceMode(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<WorkspaceModeView> {
  return apiFetch<WorkspaceModeView>(path(workspaceId), { signal });
}

/** `workspace_mode_set`: needs `workspace.manage`, the second step and the current version. */
export function setWorkspaceMode(
  workspaceId: string,
  mode: Mode,
  version: number,
): Promise<WorkspaceModeView> {
  return apiFetch<WorkspaceModeView>(path(workspaceId), {
    method: 'PUT',
    body: { mode },
    ifMatch: `"${version}"`,
  });
}
