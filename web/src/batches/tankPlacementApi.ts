import type { components, operations } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type TankTour = operations['tank_tour_get']['responses'][200]['content']['application/json'];
export type NewVesselPlacement = components['schemas']['NewVesselPlacement'];
export type VesselPlacement = components['schemas']['VesselPlacement'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

/** `YYYY-MM-DD` of today in local time. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Reads the tanks of today: each row has the batch in the tank, or none. */
export function getTanksToday(workspaceId: string, signal?: AbortSignal): Promise<TankTour> {
  const query = new URLSearchParams({ date: today() });
  return apiFetch(`${base(workspaceId)}/tank-tour?${query}`, { signal });
}

/** Records the first placement of a batch in a tank (`vessels_place`). */
export function placeBatch(
  workspaceId: string,
  vesselId: string,
  body: NewVesselPlacement,
  idempotencyKey: string,
): Promise<VesselPlacement> {
  return apiFetch(`${base(workspaceId)}/vessels/${encodeURIComponent(vesselId)}/placements`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
