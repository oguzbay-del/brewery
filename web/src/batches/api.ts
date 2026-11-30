import { apiFetch } from '../api/client';

export interface Batch {
  id: string;
  code: string;
  name: string;
  stage: string;
  recipe_id: string;
  recipe_version_id: string;
  recipe_version_number: number;
  created_at: string;
  updated_at: string;
  version: number;
  actual_volume_l?: number | null;
  completed_at?: string | null;
  deleted_at?: string | null;
  engine_version?: string | null;
  equipment_id?: string | null;
  notes?: string | null;
  planned_date?: string | null;
  started_at?: string | null;
  target_volume_l?: number | null;
}
export type BatchPage = { items: Batch[]; next_cursor?: string | null };
type SummaryValues = {
  og_sg: number | null;
  fg_sg: number | null;
  abv_pct: number | null;
  volume_l: number | null;
};
export type BatchSummaryData = {
  batch: { id: string; code: string };
  plan: SummaryValues & { ibu?: number | null; color_srm?: number | null };
  actual: SummaryValues;
  difference: SummaryValues;
  ingredients: unknown[];
  steps: { done: number; total: number; items: unknown[] };
  stage_events: unknown[];
};

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listBatches(
  workspaceId: string,
  query: {
    stage?: string;
    q?: string;
    recipeId?: string;
    cursor?: string | null;
    limit?: number;
    sort?: string;
  } = {},
  signal?: AbortSignal,
): Promise<BatchPage> {
  const params = new URLSearchParams();
  if (query.stage) params.set('stage', query.stage);
  if (query.q) params.set('q', query.q);
  if (query.recipeId) params.set('recipe_id', query.recipeId);
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.sort) params.set('sort', query.sort);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return apiFetch(`${base(workspaceId)}/batches${suffix}`, { signal });
}

export function getBatch(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<Batch> {
  return apiFetch(`${base(workspaceId)}/batches/${encodeURIComponent(batchId)}`, { signal });
}

export function getBatchSummary(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<BatchSummaryData> {
  return apiFetch(`${base(workspaceId)}/batches/${encodeURIComponent(batchId)}/summary`, {
    signal,
  });
}
