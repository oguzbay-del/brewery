import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type BatchCostSummary = components['schemas']['BatchCostSummary'];
export type BatchCostItem = components['schemas']['BatchCostItem'];

export function getBatchCosts(
  workspaceId: string,
  filter: { from: string | null; recipeId: string | null },
  signal?: AbortSignal,
): Promise<BatchCostSummary> {
  const query = new URLSearchParams();
  if (filter.from) query.set('from', filter.from);
  if (filter.recipeId) query.set('recipe_id', filter.recipeId);
  const suffix = query.size > 0 ? `?${query}` : '';
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/batch-costs${suffix}`, {
    signal,
  });
}
