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
