import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type BatchQuality = components['schemas']['BatchQuality'];
export type QualityLimit = components['schemas']['QualityLimit'];
export type QualityResult = components['schemas']['QualityResult'];
export type QualityResultBody = components['schemas']['QualityResultBody'];
export type QualitySpec = components['schemas']['QualitySpec'];
export type NewQualitySpec = components['schemas']['NewQualitySpec'];
export type QualitySpecPatch = components['schemas']['QualitySpecPatch'];
export type QualityDecision = 'released' | 'held' | 'rejected';

function batchPath(workspaceId: string, batchId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}`;
}

export function getBatchQuality(workspaceId: string, batchId: string): Promise<BatchQuality> {
  return apiFetch(`${batchPath(workspaceId, batchId)}/quality`);
}

/** Saves a laboratory result. A new result replaces the old one of the same parameter. */
export function putQualityResult(
  workspaceId: string,
  batchId: string,
  parameter: string,
  body: QualityResultBody,
): Promise<QualityResult> {
  return apiFetch(
    `${batchPath(workspaceId, batchId)}/quality/results/${encodeURIComponent(parameter)}`,
    { method: 'PUT', body },
  );
}

/** Records the release decision of the batch. Each call sends a new idempotency key. */
export function decideRelease(
  workspaceId: string,
  batchId: string,
  decision: QualityDecision,
): Promise<unknown> {
  return apiFetch(`${batchPath(workspaceId, batchId)}/quality/release`, {
    method: 'POST',
    body: { decision },
    idempotencyKey: newUuid(),
  });
}

function specsPath(workspaceId: string, recipeId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/quality-specs`;
}

/** The target ranges of a recipe. They apply to all its batches. */
export async function listQualitySpecs(
  workspaceId: string,
  recipeId: string,
): Promise<QualitySpec[]> {
  const page = await apiFetch<components['schemas']['Page_QualitySpec']>(
    specsPath(workspaceId, recipeId),
  );
  return page.items;
}

/** Adds a target range. Each call sends a new idempotency key. */
export function createQualitySpec(
  workspaceId: string,
  recipeId: string,
  body: NewQualitySpec,
): Promise<QualitySpec> {
  return apiFetch(specsPath(workspaceId, recipeId), {
    method: 'POST',
    body,
    idempotencyKey: newUuid(),
  });
}

export function updateQualitySpec(
  workspaceId: string,
  spec: QualitySpec,
  patch: QualitySpecPatch,
): Promise<QualitySpec> {
  return apiFetch(`${specsPath(workspaceId, spec.recipe_id)}/${encodeURIComponent(spec.id)}`, {
    method: 'PATCH',
    body: patch,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${spec.version}"`,
  });
}

/** `reason`: necessary when an open batch has a result outside the range (`/reason`, `required`). */
export function deleteQualitySpec(
  workspaceId: string,
  spec: QualitySpec,
  reason?: string,
): Promise<void> {
  const query = reason ? `?${new URLSearchParams({ reason }).toString()}` : '';
  const path = `${specsPath(workspaceId, spec.recipe_id)}/${encodeURIComponent(spec.id)}`;
  return apiFetch(`${path}${query}`, {
    method: 'DELETE',
    ifMatch: `"${spec.version}"`,
  });
}
