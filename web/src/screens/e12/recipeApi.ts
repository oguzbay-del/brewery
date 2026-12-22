import { apiFetch, apiFetchResponse } from '../../api/client';
import { updateRecipeDraft, type VersionInput } from '../../recipes/draft/api';
import type { RecipeVersion, WaterAdditionLine } from '../../recipes/editor/api';
import type { WaterCalculateResponse } from './api';

export type { WaterAdditionLine };

/** A copy of a water profile row in `water_snapshot.source` (the server reads these keys). */
export interface WaterSource {
  water_profile_id?: string | null;
  name?: string | null;
  calcium_mg_l?: number | null;
  magnesium_mg_l?: number | null;
  sodium_mg_l?: number | null;
  sulfate_mg_l?: number | null;
  chloride_mg_l?: number | null;
  bicarbonate_mg_l?: number | null;
  ph?: number | null;
}

export interface WaterSnapshot {
  source?: WaterSource | null;
  target_ph?: number | null;
  ph_model?: 'mph3' | 'bw' | null;
  [key: string]: unknown;
}

export interface IonProfile {
  calcium_ppm?: number;
  magnesium_ppm?: number;
  sodium_ppm?: number;
  sulfate_ppm?: number;
  chloride_ppm?: number;
  bicarbonate_ppm?: number;
}

/** `water_profile` of the recipe calculation summary (B9). The server calculates all of it. */
export type RecipeWaterProfile = WaterCalculateResponse & {
  base?: IonProfile | null;
  mash?: IonProfile | null;
  inputs?: {
    mash_thickness_l_per_kg?: number;
    target_ph?: number;
    ph_model?: string;
    ignored?: { agent: string; stage: string; reason: string }[];
  };
};

export interface RecipeWaterSummary {
  water_profile?: RecipeWaterProfile | null;
}

export type WaterVersion = Omit<RecipeVersion, 'water_snapshot' | 'calc_summary'> & {
  water_snapshot?: WaterSnapshot | null;
  calc_summary?: RecipeWaterSummary | null;
};

export interface LoadedVersion {
  version: WaterVersion;
  etag: string;
}

function versionPath(workspaceId: string, versionId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`;
}

/** Reads a recipe version with its ETag (the save needs `If-Match`). */
export async function getWaterVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<LoadedVersion> {
  const response = await apiFetchResponse(versionPath(workspaceId, versionId), { signal });
  const etag = response.headers.get('etag') ?? '';
  return { version: (await response.json()) as WaterVersion, etag };
}

/** Calculates the version on the server. The summary holds `water_profile`. */
export function calculateWaterVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<RecipeWaterSummary> {
  return apiFetch(`${versionPath(workspaceId, versionId)}/calculate`, { method: 'POST', signal });
}

/** Saves the water snapshot and the water addition lines of a draft. */
export async function saveWaterDraft(
  workspaceId: string,
  versionId: string,
  patch: { water_snapshot: WaterSnapshot; water_additions: WaterAdditionLine[] },
  etag: string,
  signal?: AbortSignal,
): Promise<LoadedVersion> {
  const result = await updateRecipeDraft(
    workspaceId,
    versionId,
    patch as unknown as VersionInput,
    etag,
    signal,
  );
  return { version: result.body as WaterVersion, etag: result.etag };
}
