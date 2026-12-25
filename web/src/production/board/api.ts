import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Vessel = components['schemas']['Vessel'];
export type VesselCreate = components['schemas']['VesselCreate'];
export type VesselKind = NonNullable<VesselCreate['kind']>;

/** `vessels_create`. The server requires the `Idempotency-Key` header. */
export function createVessel(
  workspaceId: string,
  body: VesselCreate,
  idempotencyKey: string,
): Promise<Vessel> {
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
