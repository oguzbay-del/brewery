import { apiFetch } from '../../api/client';

/** The response of `recipe_version_compare` is an untyped object in the contract. */
export interface CompareVersionBrief {
  id: string;
  recipe_id: string;
  number: number;
  status?: string;
}

export interface CompareFieldDiff {
  field: string;
  a?: unknown;
  b?: unknown;
}

export interface CompareSection {
  added: Record<string, unknown>[];
  removed: Record<string, unknown>[];
  changed: { key: string; fields: CompareFieldDiff[] }[];
}

export interface RecipeCompare {
  a: CompareVersionBrief;
  b: CompareVersionBrief;
  fields: CompareFieldDiff[];
  lines: Record<string, CompareSection>;
  summary: CompareFieldDiff[];
}

export function compareRecipeVersions(
  workspaceId: string,
  versionId: string,
  otherId: string,
  signal?: AbortSignal,
): Promise<RecipeCompare> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/compare/${encodeURIComponent(otherId)}`;
  return apiFetch(path, { signal });
}
