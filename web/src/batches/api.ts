import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Batch = components['schemas']['Batch'];
export type BatchPage = { items: Batch[]; next_cursor: string | null };

/**
 * Server limit for a tasting note, in characters. Keep in step with `TASTING_NOTE_MAX` in
 * `sunucu/crates/api/src/batches.rs` (4000).
 */
export const TASTING_NOTE_MAX = 4000;

interface BatchSummaryStep {
  id?: string;
  name?: string;
  planned_seconds?: number;
  actual_seconds?: number;
}

export type BatchSummaryData = {
  batch?: {
    id: string;
    code: string;
    version?: number;
    tasting_note?: string | null;
    recipe_id?: string;
    recipe_version_id?: string;
  };
  plan?: Record<string, unknown>;
  actual?: Record<string, unknown>;
  difference?: Record<string, unknown>;
  ingredients?: unknown[];
  steps?: { done: number; total: number; items: BatchSummaryStep[] };
  stage_events?: unknown[];
  tasting_note?: string | null;
};

export type BatchTastingNotePatch = { tasting_note: string };

export type BatchTastingNote = {
  id?: string;
  tasting_note?: string | null;
  version?: number;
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
    /** `id` or `-id` (newest first). */
    sort?: 'id' | '-id';
  } = {},
  signal?: AbortSignal,
): Promise<BatchPage> {
  const params = new URLSearchParams();
  if (query.stage) params.set('stage', query.stage);
  if (query.q) params.set('q', query.q);
  if (query.recipeId) params.set('recipe_id', query.recipeId);
  if (query.cursor) params.set('cursor', query.cursor);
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

/** Writes the tasting note of a batch (`batch_update`, merge patch with `If-Match`). */
export function updateTastingNote(
  workspaceId: string,
  batchId: string,
  note: string,
  version: number,
  signal?: AbortSignal,
): Promise<BatchTastingNote> {
  const patch: BatchTastingNotePatch = { tasting_note: note };
  return apiFetch<BatchTastingNote>(`${base(workspaceId)}/batches/${encodeURIComponent(batchId)}`, {
    method: 'PATCH',
    contentType: 'application/merge-patch+json',
    ifMatch: `"${version}"`,
    body: patch,
    signal,
  });
}

export type BatchStage = Batch['stage'];

/**
 * Moves a batch to its next stage, or cancels it (`batch_transition` with `If-Match`).
 * `emptiedAt` says when the tank was emptied; only with `completed` or `cancelled`.
 */
export function transitionBatch(
  workspaceId: string,
  batchId: string,
  toStage: BatchStage,
  version: number,
  emptiedAt?: string,
): Promise<Batch> {
  return apiFetch<Batch>(
    `${base(workspaceId)}/batches/${encodeURIComponent(batchId)}/transitions`,
    {
      method: 'POST',
      ifMatch: `"${version}"`,
      body: { to_stage: toStage, ...(emptiedAt && { emptied_at: emptiedAt }) },
    },
  );
}

/** Deletes a batch (`batch_delete`, soft delete with `If-Match`). Its tank becomes free. */
export function deleteBatch(workspaceId: string, batchId: string, version: number): Promise<void> {
  return apiFetch(`${base(workspaceId)}/batches/${encodeURIComponent(batchId)}`, {
    method: 'DELETE',
    ifMatch: `"${version}"`,
  });
}
