import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Batch = components['schemas']['Batch'];
export type BatchPage = { items: Batch[]; next_cursor: string | null };

interface BatchSummaryStep {
  id?: string;
  name?: string;
  planned_seconds?: number;
  actual_seconds?: number;
}

export type BatchSummaryData = {
  batch?: { id: string; code: string };
  plan?: Record<string, unknown>;
  actual?: Record<string, unknown>;
  difference?: Record<string, unknown>;
  ingredients?: unknown[];
  steps?: { done: number; total: number; items: BatchSummaryStep[] };
  stage_events?: unknown[];
};

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listBatches(
  workspaceId: string,
  query: { stage?: string; q?: string; recipeId?: string; cursor?: string | null } = {},
  signal?: AbortSignal,
): Promise<BatchPage> {
  const params = new URLSearchParams();
  if (query.stage) params.set('stage', query.stage);
  if (query.q) params.set('q', query.q);
  if (query.recipeId) params.set('recipe_id', query.recipeId);
  if (query.cursor) params.set('cursor', query.cursor);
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

export interface BatchStepActual {
  id: string;
  name: string;
  planned: number | null;
  actual: number | null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function toBatchStepActuals(summary: BatchSummaryData): BatchStepActual[] {
  return (summary.steps?.items ?? []).map((step, index) => ({
    id: typeof step.id === 'string' && step.id.length > 0 ? step.id : String(index),
    name:
      typeof step.name === 'string' && step.name.length > 0 ? step.name : `#${index + 1}`,
    planned: finiteNumber(step.planned_seconds),
    actual: finiteNumber(step.actual_seconds),
  }));
}
