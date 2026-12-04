import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type WaterProfile = components['schemas']['WaterProfile'];
export type WaterProfileCreate = components['schemas']['WaterProfileCreate'];

export function createWaterProfile(
  workspaceId: string,
  body: WaterProfileCreate,
  idempotencyKey: string,
): Promise<WaterProfile> {
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/water-profiles`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
