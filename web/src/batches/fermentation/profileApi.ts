import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { getBatch } from '../api';
import { parseTargetSteps, profileStartAt, targetSegments, type TargetSegment } from './chartModel';

type BatchStep = components['schemas']['BatchStep'];

function workspacePath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

function listSteps(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<{ items: BatchStep[] }> {
  return apiFetch(`${workspacePath(workspaceId)}/batches/${encodeURIComponent(batchId)}/steps`, {
    signal,
  });
}

function getRecipeVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<{ fermentation_snapshot?: unknown }> {
  return apiFetch(
    `${workspacePath(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    { signal },
  );
}

/**
 * Loads the target band of a batch: the fermentation profile snapshot of its recipe version,
 * placed from the start of the `ferment` step.
 */
export async function loadTargetSegments(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<TargetSegment[]> {
  const batch = await getBatch(workspaceId, batchId, signal);
  const [steps, version] = await Promise.all([
    listSteps(workspaceId, batchId, signal),
    getRecipeVersion(workspaceId, batch.recipe_version_id, signal),
  ]);
  return targetSegments(
    parseTargetSteps(version.fermentation_snapshot),
    profileStartAt(steps.items, batch.started_at),
  );
}
