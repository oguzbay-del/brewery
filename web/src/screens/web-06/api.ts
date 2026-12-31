import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, apiFetchResponse } from '../../api/client';

export type Batch = components['schemas']['Batch'];
export type Equipment = components['schemas']['Equipment'];
export type Ingredient = components['schemas']['Ingredient'];
export type NewIngredient = components['schemas']['NewIngredient'];
export type CalibrationRequest = components['schemas']['CalibrationRequest'];
export type CalibrationResponse = components['schemas']['CalibrationResponse'];
export type CalibrationSuggestion = components['schemas']['CalibrationSuggestion'];
export type Preferences = components['schemas']['Preferences'];
export type PreferencesBody = components['schemas']['PreferencesBody'];
export type PackageType = components['schemas']['PackageType'];
export type CreatePackageType = components['schemas']['CreatePackageType'];
export type PackageTypePatch = components['schemas']['PackageTypePatch'];
export type EquipmentList = components['schemas']['EquipmentList'];
export type IngredientPage = components['schemas']['Page_Ingredient'];

export type AlertRule = components['schemas']['AlertRule'];
export type EscalationStep = components['schemas']['EscalationStep'];
export type NotificationShift = components['schemas']['NotificationShift'];
export type NotificationShiftInput = components['schemas']['NotificationShiftInput'];
export type Member = components['schemas']['MemberResponse'];
export type Role = components['schemas']['RoleResponse'];
/** The shift list with its version (`ETag`), which the next write sends in `If-Match`. */
export type ShiftList = { shifts: NotificationShift[]; etag: string };

type Page<T> = { items: T[]; next_cursor?: string | null };

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listIngredients(
  workspaceId: string,
  cursor: string | null = null,
  signal?: AbortSignal,
): Promise<IngredientPage> {
  const params = new URLSearchParams({ source: 'user' });
  if (cursor) params.set('cursor', cursor);
  const suffix = `?${params.toString()}`;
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
  cursor: string | null = null,
  signal?: AbortSignal,
): Promise<EquipmentList> {
  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiFetch(`${base(workspaceId)}/equipment${suffix}`, { signal });
}

export function proposeCalibration(
  workspaceId: string,
  equipmentId: string,
  body: CalibrationRequest,
): Promise<CalibrationResponse> {
  return apiFetch(
    `${base(workspaceId)}/equipment/${encodeURIComponent(equipmentId)}/calibration-proposal`,
    { method: 'POST', body },
  );
}

/** The suggestion from the last completed batches of the equipment. */
export function getCalibrationSuggestion(
  workspaceId: string,
  equipmentId: string,
  signal?: AbortSignal,
): Promise<CalibrationSuggestion> {
  return apiFetch(
    `${base(workspaceId)}/equipment/${encodeURIComponent(equipmentId)}/calibration-suggestion`,
    { signal },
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
): Promise<Preferences> {
  return apiFetch(`${base(workspaceId)}/me/notification-preferences`, {
    method: 'PUT',
    body,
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

const packageTypePath = (workspaceId: string, id: string): string =>
  `${base(workspaceId)}/package-types/${encodeURIComponent(id)}`;

export function updatePackageType(
  workspaceId: string,
  item: PackageType,
  body: PackageTypePatch,
): Promise<PackageType> {
  return apiFetch(packageTypePath(workspaceId, item.id), {
    method: 'PATCH',
    body,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${item.version}"`,
  });
}

export function deletePackageType(workspaceId: string, item: PackageType): Promise<void> {
  return apiFetch(packageTypePath(workspaceId, item.id), {
    method: 'DELETE',
    ifMatch: `"${item.version}"`,
  });
}

export function listAlertRules(workspaceId: string, signal?: AbortSignal): Promise<AlertRule[]> {
  return apiFetch(`${base(workspaceId)}/alert-rules`, { signal });
}

/** Replaces the escalation chain of a rule; an empty list removes it. */
export function putEscalation(
  workspaceId: string,
  rule: Pick<AlertRule, 'id' | 'version'>,
  escalation: EscalationStep[],
): Promise<AlertRule> {
  return apiFetch(`${base(workspaceId)}/alert-rules/${encodeURIComponent(rule.id)}`, {
    method: 'PATCH',
    body: { escalation },
    ifMatch: `"${rule.version}"`,
  });
}

export async function listShifts(workspaceId: string, signal?: AbortSignal): Promise<ShiftList> {
  const response = await apiFetchResponse(`${base(workspaceId)}/notification-shifts`, { signal });
  return {
    shifts: (await response.json()) as NotificationShift[],
    etag: response.headers.get('etag') ?? '"0"',
  };
}

/** Replaces the full shift list. */
export async function putShifts(
  workspaceId: string,
  shifts: NotificationShiftInput[],
  etag: string,
  idempotencyKey: string,
): Promise<void> {
  await apiFetchResponse(`${base(workspaceId)}/notification-shifts`, {
    method: 'PUT',
    body: { shifts },
    ifMatch: etag,
    idempotencyKey,
  });
}

/** Members and roles need the permission to manage users. */
export async function listMembers(workspaceId: string, signal?: AbortSignal): Promise<Member[]> {
  return (await apiFetch<{ items: Member[] }>(`${base(workspaceId)}/members`, { signal })).items;
}

export async function listRoles(workspaceId: string, signal?: AbortSignal): Promise<Role[]> {
  return (await apiFetch<{ items: Role[] }>(`${base(workspaceId)}/roles`, { signal })).items;
}
