import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type ConsentRequestView = components['schemas']['ConsentRequestView'];
export type ConsentWorkspace = components['schemas']['ConsentWorkspace'];
export type Decision = components['schemas']['Decision'];
export type DecisionResult = components['schemas']['DecisionResult'];

function requestPath(request: string): string {
  return `/v1/me/oauth/requests/${encodeURIComponent(request)}`;
}

/** `oauth_request_get`: the client, the requested scopes and the workspaces of the user. */
export function getConsentRequest(
  request: string,
  signal?: AbortSignal,
): Promise<ConsentRequestView> {
  return apiFetch(requestPath(request), { signal });
}

/** `oauth_request_decide`: approve or refuse. The answer is the address of the client. */
export function decideConsentRequest(request: string, decision: Decision): Promise<DecisionResult> {
  return apiFetch(`${requestPath(request)}/decision`, { body: decision });
}
