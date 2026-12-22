import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, apiFetchResponse } from '../../api/client';
import { updateRecipeDraft } from '../draft/api';
import type { VersionInput } from '../draft/api';

export type AdjustBody = components['schemas']['AdjustBody'];
export type AdjustTargetKind = components['schemas']['AdjustTargetKind'];

/** Version lines are untyped objects in the contract. */
export type AdjustLine = Record<string, unknown>;

/** Server summary of a recipe calculation (`recipe_version_calculate` shape). */
export interface AdjustSummary {
  og_sg?: number;
  fg_sg?: number;
  abv_pct?: number;
  ibu?: number;
  color_srm?: number;
}

/** Answer of `recipe_version_adjust` (an untyped object in the contract). */
export interface AdjustResult {
  target: AdjustTargetKind;
  value: number;
  status: 'adjusted' | 'unchanged' | 'out_of_range' | 'not_applicable' | 'failed';
  reached: boolean;
  color_min_srm: number | null;
  color_max_srm: number | null;
  fermentables: AdjustLine[];
  hops: AdjustLine[];
  summary: AdjustSummary | null;
}

/** The version as `recipe_version_get` returns it, with its `ETag`. */
export interface VersionWithEtag {
  version: {
    status?: string;
    fermentables?: AdjustLine[];
    hops?: AdjustLine[];
    calc_summary?: AdjustSummary | null;
  };
  etag: string | null;
}

function versionPath(workspaceId: string, versionId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`;
}

export async function getVersionWithEtag(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<VersionWithEtag> {
  const response = await apiFetchResponse(versionPath(workspaceId, versionId), { signal });
  return {
    version: (await response.json()) as VersionWithEtag['version'],
    etag: response.headers.get('etag'),
  };
}

/** Asks the server for new amounts for a target. Nothing is saved. */
export function adjustRecipeVersion(
  workspaceId: string,
  versionId: string,
  body: AdjustBody,
  signal?: AbortSignal,
): Promise<AdjustResult> {
  return apiFetch(`${versionPath(workspaceId, versionId)}/adjust`, {
    method: 'POST',
    body,
    signal,
  });
}

/** Recalculates the version on the server (`recipe_version_calculate`). */
export function calculateVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<AdjustSummary> {
  return apiFetch(`${versionPath(workspaceId, versionId)}/calculate`, { method: 'POST', signal });
}

/**
 * The current lines with the proposed `amount_kg` of the same position. The lines keep their
 * `id` and every other property, so the draft update changes only the amounts.
 */
export function linesWithProposedAmounts(
  current: AdjustLine[],
  proposed: AdjustLine[],
): AdjustLine[] {
  return current.map((line, index) => {
    const amount = proposed[index]?.amount_kg;
    return typeof amount === 'number' ? { ...line, amount_kg: amount } : line;
  });
}

/** Saves the proposed fermentable and hop amounts in the draft (`recipe_version_update`). */
export function saveProposedAmounts(
  workspaceId: string,
  versionId: string,
  current: VersionWithEtag,
  result: AdjustResult,
): Promise<unknown> {
  const patch = {
    fermentables: linesWithProposedAmounts(current.version.fermentables ?? [], result.fermentables),
    hops: linesWithProposedAmounts(current.version.hops ?? [], result.hops),
  } as unknown as VersionInput;
  if (!current.etag) {
    return Promise.reject(new Error('The recipe version response did not include an ETag'));
  }
  return updateRecipeDraft(workspaceId, versionId, patch, current.etag);
}
