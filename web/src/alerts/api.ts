import { apiFetch } from '../api/client';

export type AlertCondition = {
  schema_version: number;
  measurement: string;
  op: 'gt' | 'gte' | 'lt' | 'lte';
  value: number;
  cooldown_min: number;
};

export interface AlertRule {
  id: string;
  name: string;
  condition: AlertCondition | Record<string, unknown>;
  priority: number;
  enabled: boolean;
  muted_until?: string | null;
  scope_id?: string | null;
  scope_kind?: string | null;
  version: number;
}

export interface NewAlertRule {
  name: string;
  condition: AlertCondition;
  priority?: number | null;
  scope_id?: string | null;
  scope_kind?: string | null;
}

export interface AlertRulePatch {
  name?: string | null;
  condition?: AlertCondition | null;
  priority?: number | null;
  enabled?: boolean | null;
  muted_until?: string | null;
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listAlertRules(workspaceId: string, signal?: AbortSignal): Promise<AlertRule[]> {
  return apiFetch(`${base(workspaceId)}/alert-rules`, { signal });
}

export function createAlertRule(workspaceId: string, body: NewAlertRule): Promise<AlertRule> {
  return apiFetch(`${base(workspaceId)}/alert-rules`, {
    method: 'POST',
    body,
    idempotencyKey: crypto.randomUUID(),
  });
}

export function updateAlertRule(
  workspaceId: string,
  ruleId: string,
  body: AlertRulePatch,
  version: number,
): Promise<AlertRule> {
  return apiFetch(`${base(workspaceId)}/alert-rules/${encodeURIComponent(ruleId)}`, {
    method: 'PATCH',
    body,
    ifMatch: `"${version}"`,
  });
}

export function deleteAlertRule(
  workspaceId: string,
  ruleId: string,
  version: number,
): Promise<void> {
  return apiFetch(`${base(workspaceId)}/alert-rules/${encodeURIComponent(ruleId)}`, {
    method: 'DELETE',
    ifMatch: `"${version}"`,
  });
}
