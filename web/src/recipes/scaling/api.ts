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

export type SourceVersion = { batch_volume_l: number; status: string };

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNullableNumber(value: unknown): boolean {
  return value === undefined || value === null || isFiniteNumber(value);
}

function isNullableString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isFermentableLine(value: unknown): value is components['schemas']['FermentableLine'] {
  return (
    isRecord(value) &&
    isFiniteNumber(value.amount_kg) &&
    isNullableNumber(value.color_srm) &&
    isNullableString(value.name)
  );
}

function isHopLine(value: unknown): value is components['schemas']['HopLine'] {
  return (
    isRecord(value) &&
    isFiniteNumber(value.amount_kg) &&
    isNullableNumber(value.alpha_pct) &&
    isNullableString(value.form) &&
    isNullableString(value.name)
  );
}

function isYeastLine(value: unknown): value is components['schemas']['YeastLine'] {
  return (
    isRecord(value) &&
    isNullableNumber(value.amount_kg) &&
    isNullableNumber(value.packs) &&
    isNullableNumber(value.total_cells_billion) &&
    isNullableNumber(value.viable_cells_billion) &&
    (value.use_packages === undefined ||
      value.use_packages === null ||
      typeof value.use_packages === 'boolean') &&
    isNullableString(value.name)
  );
}

function isMiscLine(value: unknown): value is components['schemas']['MiscLine'] {
  return (
    isRecord(value) &&
    isFiniteNumber(value.amount) &&
    (value.is_liquid === undefined ||
      value.is_liquid === null ||
      typeof value.is_liquid === 'boolean') &&
    isNullableString(value.name)
  );
}

function isWaterAdditionLine(value: unknown): value is components['schemas']['WaterAdditionLine'] {
  return (
    isRecord(value) &&
    typeof value.agent === 'string' &&
    isFiniteNumber(value.amount_kg) &&
    isNullableNumber(value.concentration_pct)
  );
}

function parseSourceVersion(value: unknown): SourceVersion {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.batch_volume_l) ||
    value.batch_volume_l <= 0 ||
    typeof value.status !== 'string'
  ) {
    throw new Error('Invalid recipe version response');
  }
  return { batch_volume_l: value.batch_volume_l, status: value.status };
}

function parseScalePreview(value: unknown): ScalePreview {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.factor) ||
    value.factor <= 0 ||
    !isFiniteNumber(value.batch_volume_l) ||
    value.batch_volume_l <= 0 ||
    !isNullableNumber(value.boil_volume_l) ||
    !Array.isArray(value.fermentables) ||
    !value.fermentables.every(isFermentableLine) ||
    !Array.isArray(value.hops) ||
    !value.hops.every(isHopLine) ||
    !Array.isArray(value.yeasts) ||
    !value.yeasts.every(isYeastLine) ||
    !Array.isArray(value.miscs) ||
    !value.miscs.every(isMiscLine) ||
    !Array.isArray(value.water_additions) ||
    !value.water_additions.every(isWaterAdditionLine) ||
    !('summary' in value)
  ) {
    throw new Error('Invalid recipe scale response');
  }
  return value as ScalePreview;
}

export async function getRecipeVersion(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<SourceVersion> {
  const value = await apiFetch<unknown>(`${base(workspaceId)}/${encodeURIComponent(versionId)}`, {
    signal,
  });
  return parseSourceVersion(value);
}

export async function previewRecipeScale(
  workspaceId: string,
  versionId: string,
  body: ScaleBody,
  signal?: AbortSignal,
): Promise<ScalePreview> {
  const value = await apiFetch<unknown>(
    `${base(workspaceId)}/${encodeURIComponent(versionId)}/scale`,
    {
      method: 'POST',
      body,
      signal,
    },
  );
  return parseScalePreview(value);
}
