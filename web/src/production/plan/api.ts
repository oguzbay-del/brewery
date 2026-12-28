import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type TankPlan = components['schemas']['TankPlan'];
export type TankPlanEntry = components['schemas']['TankPlanEntry'];
export type TankPlanVessel = components['schemas']['TankPlanVessel'];
export type NewPlannedPlacement = components['schemas']['NewPlannedPlacement'];

export interface PlanBatch {
  id: string;
  label: string;
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function getTankPlan(
  workspaceId: string,
  from: string | null,
  days: number,
  signal?: AbortSignal,
): Promise<TankPlan> {
  const query = new URLSearchParams({ days: String(days) });
  if (from) query.set('from', from);
  return apiFetch(`${base(workspaceId)}/tank-plan?${query}`, { signal });
}

/** The newest batches that are not closed. */
export async function getOpenBatches(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<PlanBatch[]> {
  const page = await apiFetch<{ items: components['schemas']['Batch'][] }>(
    `${base(workspaceId)}/batches?limit=200`,
    { signal },
  );
  return page.items
    .filter((batch) => batch.stage !== 'completed' && batch.stage !== 'cancelled')
    .map((batch) => ({
      id: batch.id,
      label: batch.name ? `${batch.name} · ${batch.code}` : batch.code,
    }));
}

export function planPlacement(
  workspaceId: string,
  vesselId: string,
  body: NewPlannedPlacement,
  idempotencyKey: string,
): Promise<unknown> {
  return apiFetch(
    `${base(workspaceId)}/vessels/${encodeURIComponent(vesselId)}/planned-placements`,
    { method: 'POST', body, idempotencyKey },
  );
}

export function removePlannedPlacement(
  workspaceId: string,
  vesselId: string,
  occupancyId: string,
): Promise<void> {
  return apiFetch(
    `${base(workspaceId)}/vessels/${encodeURIComponent(vesselId)}/planned-placements/${encodeURIComponent(occupancyId)}`,
    { method: 'DELETE' },
  );
}
