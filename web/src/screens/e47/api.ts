import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import type { VersionWithEtag } from '../../recipes/adjust/api';
import { updateRecipeDraft, type VersionInput } from '../../recipes/draft/api';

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

/** The figures of a calculation that the screen compares. */
export interface ScaleSummary {
  og_sg?: number | null;
  ibu?: number | null;
  color_srm?: number | null;
  water?: { total_water_l?: number | null } | null;
}

export interface RecipeVersionLines extends LineSections {
  batch_volume_l?: number;
  /** The stored calculation of the version. */
  calc_summary?: ScaleSummary | null;
}

export interface ScaledRecipe extends LineSections {
  factor: number;
  batch_volume_l: number;
  boil_volume_l?: number | null;
  efficiency_pct?: number | null;
  mash_snapshot?: Record<string, unknown> | null;
  /** `false` when the engine cannot reach the target of the source recipe. */
  og_reached?: boolean | null;
  ibu_reached?: boolean | null;
  /** The calculation of the scaled recipe. */
  summary?: ScaleSummary | null;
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

const lineSections = ['fermentables', 'hops', 'yeasts', 'miscs', 'water_additions'] as const;
const amountKeys = ['amount_kg', 'amount', 'packs'] as const;

/** The current lines with the scaled amounts of the same position. All other fields stay. */
function scaledLines(current: RecipeLine[], scaled: RecipeLine[]): RecipeLine[] {
  return current.map((line, index) => {
    const next = { ...line };
    for (const key of amountKeys) {
      const value = scaled[index]?.[key];
      if (typeof value === 'number') next[key] = value;
    }
    return next;
  });
}

/** Saves the preview in the draft (`recipe_version_update`). */
export function saveScaled(
  workspaceId: string,
  versionId: string,
  current: VersionWithEtag,
  scaled: ScaledRecipe,
  equipmentId?: string,
): Promise<unknown> {
  if (!current.etag) {
    return Promise.reject(new Error('The recipe version response did not include an ETag'));
  }
  const version = current.version as LineSections;
  const patch: Record<string, unknown> = { batch_volume_l: scaled.batch_volume_l };
  // The amounts belong to these values of the preview. A `null` in a merge patch removes a
  // field, so an absent value is not sent.
  if (scaled.boil_volume_l != null) patch.boil_volume_l = scaled.boil_volume_l;
  if (scaled.efficiency_pct != null) patch.efficiency_pct = scaled.efficiency_pct;
  if (scaled.mash_snapshot != null) patch.mash_snapshot = scaled.mash_snapshot;
  for (const section of lineSections) {
    const next = scaled[section];
    if (next) patch[section] = scaledLines(version[section] ?? [], next);
  }
  if (equipmentId) patch.equipment_id = equipmentId;
  return updateRecipeDraft(workspaceId, versionId, patch as VersionInput, current.etag);
}
