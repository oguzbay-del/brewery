import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type NewSupportRequest = components['schemas']['NewRequest'];
export type SupportRequestPage = components['schemas']['Page_SupportRequest'];
export type SupportRequestDetail = components['schemas']['RequestDetail'];

function requestPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/support/requests`;
}

function newIdempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}

export function listSupportRequests(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<SupportRequestPage> {
  return apiFetch(`${requestPath(workspaceId)}?limit=100`, { signal });
}

export function createSupportRequest(
  workspaceId: string,
  request: NewSupportRequest,
): Promise<SupportRequestDetail> {
  return apiFetch(requestPath(workspaceId), {
    body: request,
    idempotencyKey: newIdempotencyKey(),
  });
}

export function getSupportRequest(
  workspaceId: string,
  requestId: string,
  signal?: AbortSignal,
): Promise<SupportRequestDetail> {
  return apiFetch(`${requestPath(workspaceId)}/${encodeURIComponent(requestId)}`, { signal });
}

export function resolveSupportRequest(
  workspaceId: string,
  requestId: string,
): Promise<SupportRequestDetail> {
  return apiFetch(`${requestPath(workspaceId)}/${encodeURIComponent(requestId)}/resolve`, {
    method: 'POST',
  });
}
