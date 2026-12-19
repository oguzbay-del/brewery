import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';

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

/** Marks a support request as resolved (`supportrequest_resolve`). The server checks the status. */
export function resolveSupportRequest(
  workspaceId: string,
  requestId: string,
): Promise<RequestDetail> {
  return apiFetch(`${requestPath(workspaceId, requestId)}/resolve`, { method: 'POST' });
}

export type SupportFailureKind = 'permission' | 'error';

export interface SupportFailure {
  kind: SupportFailureKind;
  status: { title: string; description: string };
}

const SUPPORT_FAILURE_STATES: Record<number, SupportFailure | undefined> = {
  403: {
    kind: 'permission',
    status: {
      title: 'Support access is not allowed',
      description: 'Your role does not allow this support action.',
    },
  },
  409: {
    kind: 'error',
    status: {
      title: 'The support request is in a conflicting state',
      description: 'The request changed. Reload it and try the action again.',
    },
  },
  429: {
    kind: 'error',
    status: {
      title: 'Too many support requests',
      description: 'Wait a moment before you try the support action again.',
    },
  },
};

const SUPPORT_FAILURE_FALLBACK: SupportFailure = {
  kind: 'error',
  status: {
    title: 'The support action failed',
    description: 'Try the support action again.',
  },
};

/**
 * Maps the HTTP answer of a support call to a visible screen state. The server
 * owns every support rule; the client only shows the answer.
 */
export function supportFailureForStatus(status: number | undefined): SupportFailure {
  if (status !== undefined) {
    const mapped = SUPPORT_FAILURE_STATES[status];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return SUPPORT_FAILURE_FALLBACK;
}

/** Maps an error from a support call to a visible screen state. */
export function supportFailure(error: unknown): SupportFailure {
  return supportFailureForStatus(error instanceof ApiError ? error.status : undefined);
}
