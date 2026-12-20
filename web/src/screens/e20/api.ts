import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type ReviewQueue = components['schemas']['ReviewQueue'];
export type ReviewQueueItem = components['schemas']['ReviewQueueItem'];
export type ReviewedVersion = components['schemas']['ReviewedVersion'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

function step(
  workspaceId: string,
  versionId: string,
  op: 'approve' | 'reject' | 'release',
  rowVersion: number,
  body: object,
): Promise<ReviewedVersion> {
  return apiFetch(`${base(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/${op}`, {
    method: 'POST',
    body,
    ifMatch: `"${rowVersion}"`,
  });
}

/** The versions that wait for an approver (in review, or approved and not released). */
export function listReviewQueue(workspaceId: string): Promise<ReviewQueue> {
  return apiFetch(`${base(workspaceId)}/recipe-reviews`);
}

export function approveVersion(workspaceId: string, item: ReviewQueueItem) {
  return step(workspaceId, item.version_id, 'approve', item.version, {});
}

export function releaseVersion(workspaceId: string, item: ReviewQueueItem) {
  return step(workspaceId, item.version_id, 'release', item.version, {});
}

export function rejectVersion(workspaceId: string, item: ReviewQueueItem, reason: string) {
  return step(workspaceId, item.version_id, 'reject', item.version, { reason });
}
