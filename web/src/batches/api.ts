import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Batch = components['schemas']['Batch'];
export type BatchPage = { items: Batch[]; next_cursor: string | null };
export type BatchSummaryData = {
  batch?: { id: string; code: string };
  plan?: Record<string, unknown>;
  actual?: Record<string, unknown>;
  difference?: Record<string, unknown>;
  ingredients?: unknown[];
  steps?: { done: number; total: number; items: unknown[] };
  batchstep_list?: unknown[];
  batchactual_list?: unknown[];
  batchactuals?: unknown[];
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function firstNumber(row: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function firstString(row: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  return null;
}

function stepRows(summary: BatchSummaryData): unknown[] {
  const list = asArray(summary.batchstep_list);
  return list.length > 0 ? list : asArray(summary.steps?.items);
}

function actualRows(summary: BatchSummaryData): unknown[] {
  const list = asArray(summary.batchactual_list);
  return list.length > 0 ? list : asArray(summary.batchactuals);
}

function actualSecondsByStep(rows: unknown[]): Map<string, number | null> {
  const actuals = new Map<string, number | null>();
  for (const item of rows) {
    const row = isRecord(item) ? item : {};
    const id = firstString(row, ['batchstep_id', 'step_id', 'id']);
    if (id === null) {
      continue;
    }
    actuals.set(id, firstNumber(row, ['actual_seconds']));
  }
  return actuals;
}

export function toBatchStepActuals(summary: BatchSummaryData): BatchStepActual[] {
  const actuals = actualSecondsByStep(actualRows(summary));
  return stepRows(summary).map((item, index) => {
    const row = isRecord(item) ? item : {};
    const id = firstString(row, ['batchstep_id', 'id']) ?? String(index);
    const ownActual = firstNumber(row, ['actual_seconds']);
    return {
      id,
      name: firstString(row, ['name', 'batchstep_name', 'label']) ?? `#${index + 1}`,
      planned: firstNumber(row, ['planned_seconds']),
      actual: actuals.has(id) ? (actuals.get(id) ?? null) : ownActual,
    };
  });
}
