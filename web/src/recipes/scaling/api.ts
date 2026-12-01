import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type ScaleBody = components['schemas']['ScaleBody'];
export type ScalePreview = {
  factor: number;
  batch_volume_l: number;
  boil_volume_l?: number | null;
  fermentables: components['schemas']['FermentableLine'][];
  hops: components['schemas']['HopLine'][];
  yeasts: components['schemas']['YeastLine'][];
  miscs: components['schemas']['MiscLine'][];
  water_additions: components['schemas']['WaterAdditionLine'][];
  summary: unknown;
};

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions`;
}

export function getRecipeVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(versionId)}`, { signal });
}

export function previewRecipeScale(
  workspaceId: string,
  versionId: string,
  body: ScaleBody,
  signal?: AbortSignal,
): Promise<unknown> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(versionId)}/scale`, {
    method: 'POST',
    body,
    signal,
  });
}
