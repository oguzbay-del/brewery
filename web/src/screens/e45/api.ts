import type { operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

type GetTankTour = operations['tank_tour_get'];
export type TankTour = GetTankTour['responses'][200]['content']['application/json'];

export function getTankTour(
  workspaceId: string,
  date: string,
  signal?: AbortSignal,
): Promise<TankTour> {
  const query = new URLSearchParams({ date });
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/tank-tour?${query}`, {
    signal,
  });
}
