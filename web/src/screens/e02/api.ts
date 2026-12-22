import { apiFetch, apiFetchResponse, newUuid } from '../../api/client';
import type { RecipeVersion } from '../../recipes/editor/api';

function workspacePath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export interface VersionWithEtag {
  version: RecipeVersion;
  etag: string;
}

/** `recipe_version_get` with the `ETag` that a draft update needs in `If-Match`. */
export async function getVersionWithEtag(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<VersionWithEtag> {
  const response = await apiFetchResponse(
    `${workspacePath(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    { signal },
  );
  const version = (await response.json()) as RecipeVersion;
  const etag = response.headers.get('etag') ?? `"${version.version}"`;
  return { version, etag };
}

/** `recipe_version_create`: starts a new draft that copies the last published version. */
export function createDraft(
  workspaceId: string,
  recipeId: string,
  idempotencyKey: string = newUuid(),
  signal?: AbortSignal,
): Promise<RecipeVersion> {
  return apiFetch<RecipeVersion>(
    `${workspacePath(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/versions`,
    { method: 'POST', body: {}, idempotencyKey, signal },
  );
}

/** `recipe_version_publish`: calculates and approves the draft (Home mode, or an approver). */
export function publishVersion(
  workspaceId: string,
  versionId: string,
  etag: string,
  idempotencyKey: string = newUuid(),
): Promise<RecipeVersion> {
  return apiFetch<RecipeVersion>(
    `${workspacePath(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/publish`,
    { method: 'POST', body: {}, ifMatch: etag, idempotencyKey },
  );
}

/** `recipe_version_submit_review`: sends the draft to the approvers (Business mode, E20). */
export function submitForReview(
  workspaceId: string,
  versionId: string,
  etag: string,
): Promise<{ review_state: string }> {
  return apiFetch<{ review_state: string }>(
    `${workspacePath(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/submit-review`,
    { method: 'POST', body: {}, ifMatch: etag },
  );
}
