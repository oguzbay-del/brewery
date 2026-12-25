import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type ScaleBody = components['schemas']['ScaleBody'];

/** The version and the scale response are untyped objects in the contract. */
export type RecipeLine = Record<string, unknown>;

export interface LineSections {
  fermentables?: RecipeLine[];
  hops?: RecipeLine[];
  yeasts?: RecipeLine[];
  miscs?: RecipeLine[];
  water_additions?: RecipeLine[];
}

export interface RecipeVersionLines extends LineSections {
  batch_volume_l?: number;
}

export interface ScaledRecipe extends LineSections {
  factor: number;
  batch_volume_l: number;
  /** `false` when the engine cannot reach the target of the source recipe. */
  og_reached?: boolean | null;
  ibu_reached?: boolean | null;
}

function versionPath(workspaceId: string, versionId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`;
}

export function getRecipeVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<RecipeVersionLines> {
  return apiFetch(versionPath(workspaceId, versionId), { signal });
}

export function scaleRecipeVersion(
  workspaceId: string,
  versionId: string,
  body: ScaleBody,
  signal?: AbortSignal,
): Promise<ScaledRecipe> {
  return apiFetch(`${versionPath(workspaceId, versionId)}/scale`, {
    method: 'POST',
    body,
    signal,
  });
}
