import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type WaterProfile = components['schemas']['WaterProfile'];
export type WaterProfileList = components['schemas']['WaterProfileList'];

/** Request and response of `tool_water_calculate` are untyped objects in the contract. */
export interface WaterCalculateRequest {
  kind: string;
  waters: { amount_l: number; ph?: number | null; ions: Record<string, number | undefined> }[];
  salts: { salt: string; amount_g: number; usage: 'mash' }[];
  volumes?: Record<string, number | boolean>;
  mash_ph?: {
    grains: { amount_kg: number; color_srm: number; kind: string }[];
    mash_thickness_l_per_kg: number;
    target_ph: number;
    acids: { acid: string; volume_ml: number; concentration_pct: number }[];
  };
}

export interface WaterCalculateResponse {
  water_ph?: number | null;
  mash_ph?: {
    grist_ph?: number;
    estimated_ph?: number;
    adjusted_ph?: number;
    grain_kg?: number;
  } | null;
  mash_stats?: {
    alkalinity_ppm?: number;
    hardness_ppm?: number;
    residual_alkalinity_ppm?: number;
    sulfate_chloride_ratio?: number;
  } | null;
  warnings?: string[];
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listWaterProfiles(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<WaterProfileList> {
  return apiFetch(`${base(workspaceId)}/water-profiles`, { signal });
}

export function calculateWater(
  workspaceId: string,
  body: WaterCalculateRequest,
  signal?: AbortSignal,
): Promise<WaterCalculateResponse> {
  return apiFetch(`${base(workspaceId)}/tools/water-calculate`, {
    method: 'POST',
    body,
    signal,
  });
}

/** Request of `tool_profile_match`. The contract types it as a free object. */
export interface ProfileMatchRequest {
  kind: string;
  waters: { amount_l: number; ph: number; ions: Record<string, number> }[];
  target: Record<string, number>;
  volumes: { mash_water_l: number; sparge_l: number };
  excluded: string[];
  combine_salts: boolean;
}

export interface ProfileMatchResponse {
  mash?: { salt: string; amount_g: number }[];
  sparge?: { salt: string; amount_g: number }[];
  best_fit?: Record<string, number> | null;
}

/** `tool_profile_match`: the server finds the salt amounts for the target water. */
export function matchWaterProfile(
  workspaceId: string,
  body: ProfileMatchRequest,
): Promise<ProfileMatchResponse> {
  return apiFetch(`${base(workspaceId)}/tools/profile-match`, { method: 'POST', body });
}
