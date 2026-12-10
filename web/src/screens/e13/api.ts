// Typed calls for the E13 screen. The calculation engine runs on the server.
// This module reads data and formats the values for the table only.

export interface MashStepRow {
  id: string;
  name: string;
  method: string;
  temperature: string;
  duration: string;
  water: string;
}

/** One step of a mash profile (OpenAPI `MashStep`). */
export interface MashStepDto {
  kind: 'infusion' | 'decoction' | 'temperature';
  name?: string | null;
  ramp_min?: number;
  temp_c: number;
  time_min: number;
  infusion_l?: number | null;
  infusion_temp_c?: number | null;
}

/** A mash profile (OpenAPI `MashProfile`). Only the fields that this screen reads. */
export interface MashProfileDto {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
  name?: string | null;
  notes?: string | null;
  biab?: boolean;
  grain_temp_c?: number | null;
  sparge_temp_c?: number | null;
  target_ph?: number | null;
  steps?: MashStepDto[];
}

export interface MashProfileListDto {
  items: MashProfileDto[];
  next_cursor: string | null;
}

export interface MashProfileCreateDto {
  name: string;
  notes?: string | null;
  biab?: boolean;
  grain_temp_c?: number | null;
  sparge_temp_c?: number | null;
  target_ph?: number | null;
  steps?: MashStepDto[];
}

export type MashProfilePatchDto = Partial<MashProfileCreateDto>;

/** Mash snapshot of a recipe version (OpenAPI `VersionInput.mash_snapshot`). */
export interface RecipeVersionMashSnapshot {
  biab?: boolean;
  steps?: MashStepDto[];
}

/** Fields of `recipe_version_get` that this screen reads. */
export interface RecipeVersionDto {
  id: string;
  recipe_id?: string;
  number?: number;
  status?: string;
  mash_snapshot?: RecipeVersionMashSnapshot | null;
}

interface RequestOptions {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined && headers['content-type'] === undefined) {
    headers['content-type'] = 'application/json';
  }
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers,
    body: options.body,
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  if (response.status === 204) {
    return undefined as unknown as T;
  }
  return (await response.json()) as T;
}

function methodLabel(kind: string): string {
  switch (kind) {
    case 'infusion':
      return 'Infusion';
    case 'decoction':
      return 'Decoction';
    case 'temperature':
      return 'Temperature';
    default:
      return kind;
  }
}

function stepName(step: MashStepDto): string {
  if (step.name) {
    return step.name;
  }
  return methodLabel(step.kind);
}

function formatTemperature(celsius: number): string {
  return `${celsius} °C`;
}

function formatDuration(minutes: number): string {
  return `${minutes} min`;
}

function formatWater(litres: number | null | undefined): string {
  return litres === null || litres === undefined ? '—' : `${litres} L`;
}

/** Turns the mash snapshot of a recipe version into table rows. */
export function mashStepsFromSnapshot(
  snapshot: RecipeVersionMashSnapshot | null | undefined,
): MashStepRow[] {
  const steps = snapshot?.steps ?? [];
  return steps.map((step, index) => ({
    id: `${index}-${step.kind}`,
    name: stepName(step),
    method: methodLabel(step.kind),
    temperature: formatTemperature(step.temp_c),
    duration: formatDuration(step.time_min),
    water: formatWater(step.infusion_l),
  }));
}

export function listMashProfiles(workspaceId: string): Promise<MashProfileListDto> {
  return requestJson<MashProfileListDto>(`/v1/workspaces/${workspaceId}/mash-profiles`);
}

export function getMashProfile(workspaceId: string, id: string): Promise<MashProfileDto> {
  return requestJson<MashProfileDto>(`/v1/workspaces/${workspaceId}/mash-profiles/${id}`);
}

export function createMashProfile(
  workspaceId: string,
  body: MashProfileCreateDto,
  idempotencyKey: string,
): Promise<MashProfileDto> {
  return requestJson<MashProfileDto>(`/v1/workspaces/${workspaceId}/mash-profiles`, {
    method: 'POST',
    headers: { 'idempotency-key': idempotencyKey },
    body: JSON.stringify(body),
  });
}

export function updateMashProfile(
  workspaceId: string,
  id: string,
  body: MashProfilePatchDto,
  etag?: string,
): Promise<MashProfileDto> {
  const headers: Record<string, string> = { 'content-type': 'application/merge-patch+json' };
  if (etag) {
    headers['if-match'] = etag;
  }
  return requestJson<MashProfileDto>(`/v1/workspaces/${workspaceId}/mash-profiles/${id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
  });
}

export function deleteMashProfile(workspaceId: string, id: string, etag?: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (etag) {
    headers['if-match'] = etag;
  }
  return requestJson<void>(`/v1/workspaces/${workspaceId}/mash-profiles/${id}`, {
    method: 'DELETE',
    headers,
  });
}

export function getRecipeVersion(workspaceId: string, id: string): Promise<RecipeVersionDto> {
  return requestJson<RecipeVersionDto>(`/v1/workspaces/${workspaceId}/recipe-versions/${id}`);
}
