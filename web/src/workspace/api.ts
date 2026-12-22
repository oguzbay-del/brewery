import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type WorkspaceCreateRequest = components['schemas']['WorkspaceCreateRequest'];
export type WorkspaceResponse = components['schemas']['WorkspaceResponse'];

/** `workspaces_create`: opens a workspace; the caller becomes its first administrator. */
export function createWorkspace(
  body: WorkspaceCreateRequest,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<WorkspaceResponse> {
  return apiFetch<WorkspaceResponse>('/v1/workspaces', {
    method: 'POST',
    body,
    idempotencyKey,
    signal,
  });
}
