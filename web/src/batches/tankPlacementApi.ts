import type { components, operations } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type TankTour = operations['tank_tour_get']['responses'][200]['content']['application/json'];
export type NewVesselPlacement = components['schemas']['NewVesselPlacement'];
export type VesselPlacement = components['schemas']['VesselPlacement'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

/**
 * `YYYY-MM-DD` of the next local day. The server gives the tanks at the end of the date in the time
 * zone of the workspace. The browser can be one date behind it, and then the end of "today" is
 * already past. The next day is never past, so the answer has the open occupancies of now.
 */
function nextDay(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Reads the tanks as they are now: each row has the batch in the tank, or none. */
export function getTanksNow(workspaceId: string, signal?: AbortSignal): Promise<TankTour> {
  const query = new URLSearchParams({ date: nextDay() });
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
