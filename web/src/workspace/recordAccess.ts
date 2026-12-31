import type { WorkspaceState } from './WorkspaceProvider';

export interface RecordAccess {
  /**
   * The workspace-wide permissions and those of a share of this record. `undefined` when the
   * session had no permission list; the server then checks alone.
   */
  permissions: readonly string[] | undefined;
  /**
   * The user has this record from a share only. The server then opens the record and its
   * listed writes, but not the routes around it (publish, export, scaling, lists).
   */
  viaShare: boolean;
}

/** What the user can do with one recipe or batch. The server checks each request again. */
export function recordAccess(
  workspace: WorkspaceState,
  kind: 'recipe' | 'batch',
  id: string,
): RecordAccess {
  const permissions = workspace.status === 'ready' ? workspace.permissions : undefined;
  const share =
    workspace.status === 'ready'
      ? workspace.shares?.find((item) => item.kind === kind && item.id === id)
      : undefined;
  if (!permissions || !share) return { permissions, viaShare: false };
  const missing = share.permissions.filter((code) => !permissions.includes(code));
  return { permissions: [...permissions, ...missing], viaShare: missing.length > 0 };
}
