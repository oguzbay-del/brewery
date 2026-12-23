import { apiFetch } from '../api/client';
import { listRecipes, type Recipe } from '../recipes/list/api';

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

/** All recipes of the workspace for the recipe choice of the backward plan. */
export async function listPlanRecipes(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<Recipe[]> {
  const items: Recipe[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await listRecipes(workspaceId, { limit: 200, sort: 'name', cursor }, signal);
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
    if (cursor && seen.has(cursor)) throw new Error('The API returned a repeated page cursor.');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}
