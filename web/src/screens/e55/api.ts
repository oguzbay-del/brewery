import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Today = components['schemas']['Today'];
export type TodayItem = components['schemas']['TodayItem'];

export function getProductionToday(
  workspaceId: string,
  date: string,
  signal?: AbortSignal,
): Promise<Today> {
  const query = new URLSearchParams({ date });
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/production/today?${query.toString()}`,
    { signal },
  );
}
