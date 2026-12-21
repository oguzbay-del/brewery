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
