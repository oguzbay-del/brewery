import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Recipe = components['schemas']['Recipe'];
export type FermentableLine = components['schemas']['FermentableLine'];
export type HopLine = components['schemas']['HopLine'];
export type YeastLine = components['schemas']['YeastLine'];
export type MiscLine = components['schemas']['MiscLine'];
export type WaterAdditionLine = components['schemas']['WaterAdditionLine'];

export interface RecipeVersionSummary {
  id: string;
  recipe_id: string;
  number: number;
  status: string;
  kind: string | null;
  batch_volume_l: number | null;
  change_note: string | null;
  approved_at: string | null;
  created_at: string;
  version: number;
}

export interface RecipeVersionPage {
  items: RecipeVersionSummary[];
  next_cursor: string | null;
}

export interface RecipeCalculationSummary {
  schema_version?: number;
  engine_version?: string;
  og_sg?: number;
  fg_sg?: number;
  virtual_og_sg?: number;
  pre_boil_sg?: number;
  abv_pct?: number;
  abw_pct?: number;
  ibu?: number;
  color_srm?: number;
  color_ebc?: number;
  mash_efficiency_pct?: number;
  energy_kcal_per_100ml?: number;
  carbohydrates_g_per_100ml?: number;
  est_cells_ml?: number;
  honey_pct?: number;
  /** Share of each fermentable line in the grain bill. Old stored summaries do not have it. */
  fermentable_shares?: { line_id: string; share_pct: number }[];
}

type VersionInput = components['schemas']['VersionInput'];

export type RecipeVersion = Omit<
  VersionInput,
  'fermentables' | 'hops' | 'yeasts' | 'miscs' | 'water_additions'
> & {
  id: string;
  recipe_id: string;
  number: number;
  status: string;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  fermentables: FermentableLine[];
  hops: HopLine[];
  yeasts: YeastLine[];
  miscs: MiscLine[];
  water_additions: WaterAdditionLine[];
  calc_summary: RecipeCalculationSummary | null;
};

function workspacePath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function getRecipe(
  workspaceId: string,
  recipeId: string,
  signal?: AbortSignal,
): Promise<Recipe> {
  return apiFetch(`${workspacePath(workspaceId)}/recipes/${encodeURIComponent(recipeId)}`, {
    signal,
  });
}

export function listRecipeVersions(
  workspaceId: string,
  recipeId: string,
  signal?: AbortSignal,
): Promise<RecipeVersionPage> {
  return apiFetch(
    `${workspacePath(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/versions`,
    { signal },
  );
}

export function getRecipeVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<RecipeVersion> {
  return apiFetch(
    `${workspacePath(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    { signal },
  );
}
