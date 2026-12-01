import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Batch = components['schemas']['Batch'];
export type Equipment = components['schemas']['Equipment'];
export type Ingredient = components['schemas']['Ingredient'];
export type NewIngredient = components['schemas']['NewIngredient'];
export type CalibrationRequest = components['schemas']['CalibrationRequest'];
export type CalibrationResponse = components['schemas']['CalibrationResponse'];
export type Preferences = components['schemas']['Preferences'];
export type PreferencesBody = components['schemas']['PreferencesBody'];
export type PackageType = components['schemas']['PackageType'];
export type CreatePackageType = components['schemas']['CreatePackageType'];

type Page<T> = { items: T[]; next_cursor?: string | null };

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listIngredients(
  workspaceId: string,
  cursor: string | null = null,
  signal?: AbortSignal,
): Promise<Page<Ingredient>> {
  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiFetch(`${base(workspaceId)}/ingredients${suffix}`, { signal });
}

export function createIngredient(
  workspaceId: string,
  body: NewIngredient,
  idempotencyKey: string,
): Promise<Ingredient> {
  return apiFetch(`${base(workspaceId)}/ingredients`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function listEquipment(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<{ items: Equipment[] }> {
  return apiFetch(`${base(workspaceId)}/equipment`, { signal });
}

export function proposeCalibration(
  workspaceId: string,
  equipmentId: string,
  body: CalibrationRequest,
  idempotencyKey: string,
): Promise<CalibrationResponse> {
  return apiFetch(
    `${base(workspaceId)}/equipment/${encodeURIComponent(equipmentId)}/calibration-proposal`,
    { method: 'POST', body, idempotencyKey },
  );
}

export function updateEquipmentEfficiency(
  workspaceId: string,
  equipment: Equipment,
  efficiencyPercent: number,
): Promise<Equipment> {
  return apiFetch(`${base(workspaceId)}/equipment/${encodeURIComponent(equipment.id)}`, {
    method: 'PATCH',
    body: { efficiency_pct: efficiencyPercent },
    ifMatch: `"${equipment.version}"`,
  });
}

export function listBatches(
  workspaceId: string,
  cursor: string | null = null,
  signal?: AbortSignal,
): Promise<Page<Batch>> {
  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiFetch(`${base(workspaceId)}/batches${suffix}`, { signal });
}

export function getNotificationPreferences(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<Preferences> {
  return apiFetch(`${base(workspaceId)}/me/notification-preferences`, { signal });
}

export function putNotificationPreferences(
  workspaceId: string,
  body: PreferencesBody,
  idempotencyKey: string,
): Promise<Preferences> {
  return apiFetch(`${base(workspaceId)}/me/notification-preferences`, {
    method: 'PUT',
    body,
    idempotencyKey,
  });
}

export function listPackageTypes(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<{ items: PackageType[] }> {
  return apiFetch(`${base(workspaceId)}/package-types`, { signal });
}

export function createPackageType(
  workspaceId: string,
  body: CreatePackageType,
  idempotencyKey: string,
): Promise<PackageType> {
  return apiFetch(`${base(workspaceId)}/package-types`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
