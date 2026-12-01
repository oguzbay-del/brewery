import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type HopLine = components['schemas']['HopLine'];
export type CalculatedFigures = components['schemas']['CalculatedFigures'];

export interface RecipeBoilVersion {
  id: string;
  recipe_id: string;
  number: number;
  status: string;
  version: number;
  boil_time_min?: number | null;
  boil_volume_l?: number | null;
  hops?: HopLine[];
  calc_summary?: CalculatedFigures | null;
}

export function getRecipeBoilVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<RecipeBoilVersion> {
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    { signal },
  );
}
