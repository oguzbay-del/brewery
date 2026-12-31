import { apiErrorFromResponse } from '../api/errors';

export interface WorkspaceSearchResult {
  workspace_id: string;
  name: string;
  mode: string;
  region: string;
  pseudonym: string;
  created_at: string;
}

export interface WorkspaceSubscription {
  source: string;
  product_key: string;
  status: string;
  period_ends_at: string | null;
}

export interface WorkspaceSummary {
  workspace: {
    id: string;
    name: string;
    mode: string;
    region: string;
    country: string;
    created_at: string;
  };
  members: number;
  open_requests: number;
  access: {
    read_only: boolean;
    valid_until: string | null;
    trial_ends_at: string | null;
  };
  subscriptions: WorkspaceSubscription[];
  grant_active: boolean;
}

export type ContentKind = 'batches' | 'recipes';

export interface ContentResponse {
  items: Record<string, string | null>[];
}

export interface SupportRequestMessage {
  id: string;
  author_kind: string;
  visibility: string;
  body: string;
  retracted: boolean;
  created_at: string;
}

export interface SupportRequest {
  workspace_id: string;
  id: string;
  public_number: number;
  topic: string;
  kind: string;
  title: string;
  status: string;
  github_issue_number: number | null;
  messages: SupportRequestMessage[];
}

export interface StaffMessageInput {
  body: string;
  internal: boolean;
  reason: string;
}

export type CorrectionInput =
  | {
      kind: 'entitlement_grant' | 'entitlement_revoke' | 'subscription_reverify';
      reason: string;
      valid_until?: string | null;
    }
  | {
      kind: 'deletion_request';
      reason: string;
      user_id: string;
    };

export interface PendingCorrection {
  id: string;
  status: 'pending';
}

export interface CorrectionListRow {
  id: string;
  kind: string;
  status: string;
  reason: string;
  result: string | null;
}

export interface RevokedSessions {
  revoked: number;
}

export interface EmergencyApproval {
  grant_id: string;
}

export interface PendingEmergencyAccess {
  id: string;
  status: 'pending';
}

function reasonQuery(reason: string): string {
  return new URLSearchParams({ reason }).toString();
}

function correctionPayload(input: CorrectionInput): Record<string, unknown> {
  if (input.kind === 'deletion_request') {
    return { kind: input.kind, user_id: input.user_id, reason: input.reason };
  }
  const payload: Record<string, unknown> = { kind: input.kind, reason: input.reason };
  if (input.valid_until != null) payload.valid_until = input.valid_until;
  return payload;
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const hasBody = body !== undefined;
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: hasBody
      ? { Accept: 'application/json', 'Content-Type': 'application/json' }
      : { Accept: 'application/json' },
    ...(hasBody ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    throw await apiErrorFromResponse(response);
  }
  if (response.status === 204) {
    return undefined as unknown as T;
  }
  return (await response.json()) as T;
}

export function searchWorkspaces(q: string): Promise<WorkspaceSearchResult[]> {
  return request<WorkspaceSearchResult[]>(
    'GET',
    `/internal/v1/workspaces?${new URLSearchParams({ q }).toString()}`,
  );
}

export function getWorkspaceSummary(ws: string, reason: string): Promise<WorkspaceSummary> {
  return request<WorkspaceSummary>(
    'GET',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/summary?${reasonQuery(reason)}`,
  );
}

export function getWorkspaceContent(
  ws: string,
  kind: ContentKind,
  reason: string,
): Promise<ContentResponse> {
  return request<ContentResponse>(
    'GET',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/content/${encodeURIComponent(kind)}?${reasonQuery(reason)}`,
  );
}

export function getSupportRequest(number: number, reason: string): Promise<SupportRequest> {
  return request<SupportRequest>('GET', `/internal/v1/requests/${number}?${reasonQuery(reason)}`);
}

export function postSupportRequestMessage(
  number: number,
  input: StaffMessageInput,
): Promise<{ id: string }> {
  return request<{ id: string }>('POST', `/internal/v1/requests/${number}/messages`, {
    body: input.body,
    internal: input.internal,
    reason: input.reason,
  });
}

export function createCorrection(ws: string, input: CorrectionInput): Promise<PendingCorrection> {
  return request<PendingCorrection>(
    'POST',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/corrections`,
    correctionPayload(input),
  );
}

export function listCorrections(ws: string, reason: string): Promise<CorrectionListRow[]> {
  return request<CorrectionListRow[]>(
    'GET',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/corrections?${reasonQuery(reason)}`,
  );
}

export function revokeUserSessions(
  ws: string,
  user: string,
  reason: string,
): Promise<RevokedSessions> {
  return request<RevokedSessions>(
    'POST',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/users/${encodeURIComponent(user)}/sessions/revoke`,
    { reason },
  );
}

export function rotateDeviceKey(ws: string, device: string, reason: string): Promise<void> {
  return request<void>(
    'POST',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/devices/${encodeURIComponent(device)}/rotate-key`,
    { reason },
  );
}

export function openEmergencyAccess(ws: string, reason: string): Promise<PendingEmergencyAccess> {
  return request<PendingEmergencyAccess>(
    'POST',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/emergency-access`,
    { reason },
  );
}

/** The second approval. The reason is sent in the body when it is known. */
export function approveEmergencyAccess(
  ws: string,
  id: string,
  reason?: string,
): Promise<EmergencyApproval> {
  return request<EmergencyApproval>(
    'POST',
    `/internal/v1/workspaces/${encodeURIComponent(ws)}/emergency-access/${encodeURIComponent(id)}/approve`,
    reason === undefined ? undefined : { reason },
  );
}
