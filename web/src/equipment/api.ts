import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Equipment = components['schemas']['Equipment'];
export type EquipmentList = components['schemas']['EquipmentList'];
export type EquipmentWizardRequest = components['schemas']['EquipmentWizardRequest'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listEquipment(workspaceId: string, signal?: AbortSignal): Promise<EquipmentList> {
  return apiFetch(`${base(workspaceId)}/equipment`, { signal });
}

export function getEquipment(
  workspaceId: string,
  equipmentId: string,
  signal?: AbortSignal,
): Promise<Equipment> {
  return apiFetch(`${base(workspaceId)}/equipment/${encodeURIComponent(equipmentId)}`, { signal });
}

export function createEquipmentWizard(
  workspaceId: string,
  body: EquipmentWizardRequest,
): Promise<Equipment> {
  return apiFetch(`${base(workspaceId)}/equipment/wizard`, {
    method: 'POST',
    body,
    idempotencyKey: crypto.randomUUID(),
  });
}

export type EquipmentPatch = components['schemas']['EquipmentPatch'];

/** `equipment_update`: merge patch with the record version in `If-Match`. */
export function updateEquipment(
  workspaceId: string,
  equipmentId: string,
  patch: EquipmentPatch,
  version: number,
): Promise<Equipment> {
  return apiFetch(`${base(workspaceId)}/equipment/${encodeURIComponent(equipmentId)}`, {
    method: 'PATCH',
    contentType: 'application/merge-patch+json',
    body: patch,
    ifMatch: `"${version}"`,
  });
}

/** `equipment_delete`: soft delete with the record version in `If-Match`. */
export function deleteEquipment(
  workspaceId: string,
  equipmentId: string,
  version: number,
): Promise<void> {
  return apiFetch(`${base(workspaceId)}/equipment/${encodeURIComponent(equipmentId)}`, {
    method: 'DELETE',
    ifMatch: `"${version}"`,
  });
}
