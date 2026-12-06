import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type SupportRequest = components['schemas']['SupportRequest'];
export type SupportRequestList = components['schemas']['Page_SupportRequest'];
export type RequestDetail = components['schemas']['RequestDetail'];
export type SupportMessage = components['schemas']['SupportMessage'];
export type SupportRequestCreate = components['schemas']['NewRequest'];
export type SupportMessageCreate = components['schemas']['MessageBody'];

export interface ListSupportRequestsOptions {
  status?: string;
  limit?: number;
  cursor?: string;
}

function requestsPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/support/requests`;
}

function requestPath(workspaceId: string, requestId: string): string {
  return `${requestsPath(workspaceId)}/${encodeURIComponent(requestId)}`;
}

/** Lists the support requests that the caller opened, newest first. */
export function listSupportRequests(
  workspaceId: string,
  options: ListSupportRequestsOptions = {},
): Promise<SupportRequestList> {
  const query = new URLSearchParams();
  if (options.status !== undefined) query.set('status', options.status);
  if (options.limit !== undefined) query.set('limit', String(options.limit));
  if (options.cursor !== undefined) query.set('cursor', options.cursor);

  const suffix = query.toString();
  return apiFetch(requestsPath(workspaceId) + (suffix ? `?${suffix}` : ''));
}

/** Opens a support request with its first message. The contract marks `Idempotency-Key` required. */
export function createSupportRequest(
  workspaceId: string,
  body: SupportRequestCreate,
  idempotencyKey: string,
): Promise<RequestDetail> {
  return apiFetch(requestsPath(workspaceId), {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

/** Reads one support request with its messages. */
export function getSupportRequest(workspaceId: string, requestId: string): Promise<RequestDetail> {
  return apiFetch(requestPath(workspaceId, requestId));
}

/** Adds a message to a support request. The contract marks `Idempotency-Key` required. */
export function addSupportMessage(
  workspaceId: string,
  requestId: string,
  body: SupportMessageCreate,
  idempotencyKey: string,
): Promise<SupportMessage> {
  return apiFetch(`${requestPath(workspaceId, requestId)}/messages`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
