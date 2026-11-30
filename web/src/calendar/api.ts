import { apiFetch } from '../api/client';

export interface CalendarStep {
  id?: string;
  name?: string;
  date?: string | null;
  [key: string]: unknown;
}

export interface CalendarEntry {
  batch_id: string;
  code: string;
  name: string;
  planned_date: string | null;
  stage: string;
  steps: CalendarStep[];
}

export interface BackwardPlanRequest {
  recipe_version_id: string;
  ready_date: string;
}

export interface BackwardPlanResult {
  brew_date: string;
  conditioning_days: number;
  fermentation_days: number;
  ready_date: string;
  stages: Array<Record<string, unknown>>;
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listCalendar(
  workspaceId: string,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<{ items: CalendarEntry[] }> {
  const params = new URLSearchParams({ from, to });
  return apiFetch(`${base(workspaceId)}/calendar?${params.toString()}`, { signal });
}

export function createBackwardPlan(
  workspaceId: string,
  body: BackwardPlanRequest,
): Promise<BackwardPlanResult> {
  return apiFetch(`${base(workspaceId)}/calendar/backward-plan`, {
    method: 'POST',
    body,
  });
}
