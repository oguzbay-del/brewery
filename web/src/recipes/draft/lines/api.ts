import type { components } from '../../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../../api/client';

export type Ingredient = components['schemas']['Ingredient'];
export type IngredientKind = 'fermentable' | 'hop' | 'yeast' | 'misc';

interface IngredientPage {
  items: Ingredient[];
  next_cursor: string | null;
}

/** `ingredient_list`: library and own ingredients of one kind whose name has `query`. */
export function searchIngredients(
  workspaceId: string,
  kind: IngredientKind,
  query: string,
  signal?: AbortSignal,
): Promise<IngredientPage> {
  const params = new URLSearchParams({ kind, q: query, limit: '10' });
  return apiFetch<IngredientPage>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/ingredients?${params.toString()}`,
    { signal },
  );
}
