import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Recipe = components['schemas']['Recipe'];
export type RecipePage = components['schemas']['Page_Recipe'];
export type RecipeQuery = NonNullable<operations['recipe_list']['parameters']['query']>;

export function listRecipes(
  workspaceId: string,
  query: RecipeQuery = {},
  signal?: AbortSignal,
): Promise<RecipePage> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const suffix = params.size ? `?${params.toString()}` : '';
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/recipes${suffix}`, {
    signal,
  });
}
