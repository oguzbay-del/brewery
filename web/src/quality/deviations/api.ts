import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type ActualAmount = components['schemas']['Actual'];

export interface ActualAmountPage {
  items: ActualAmount[];
  next_cursor?: string | null;
}

const base = (workspaceId: string, batchId: string): string =>
  `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}`;

export function listActualAmounts(
  workspaceId: string,
  batchId: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<ActualAmountPage> {
  const query = new URLSearchParams({ limit: '100' });
  if (cursor !== null) query.set('cursor', cursor);
  return apiFetch<ActualAmountPage>(`${base(workspaceId, batchId)}/actuals?${query}`, { signal });
}
