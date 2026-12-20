import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type BatchQuality = components['schemas']['BatchQuality'];
export type QualityLimit = components['schemas']['QualityLimit'];
export type QualityResult = components['schemas']['QualityResult'];
export type QualityDecision = 'released' | 'held' | 'rejected';

function batchPath(workspaceId: string, batchId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}`;
}

export function getBatchQuality(workspaceId: string, batchId: string): Promise<BatchQuality> {
  return apiFetch(`${batchPath(workspaceId, batchId)}/quality`);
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
