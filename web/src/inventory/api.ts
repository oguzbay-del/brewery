import type { components, operations } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Totals = components['schemas']['Totals'];
export type LotPage = components['schemas']['Page_StockLot'];
export type IngredientPage = components['schemas']['Page_Ingredient'];
export type Ingredient = components['schemas']['Ingredient'];
export type IngredientSubstitutes = components['schemas']['IngredientSubstitutes'];
export type IngredientRecipePage = components['schemas']['Page_IngredientRecipe'];
export type IngredientRecipe = components['schemas']['IngredientRecipe'];

export type LotQuery = NonNullable<operations['stock_lot_list']['parameters']['query']>;
export type IngredientQuery = NonNullable<operations['ingredient_list']['parameters']['query']>;

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

function queryString(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function getTotals(workspaceId: string, signal?: AbortSignal): Promise<Totals> {
  return apiFetch(`${base(workspaceId)}/stock/totals`, { signal });
}

export function listLots(
  workspaceId: string,
  query: LotQuery,
  signal?: AbortSignal,
): Promise<LotPage> {
  return apiFetch(`${base(workspaceId)}/stock/lots${queryString(query)}`, { signal });
}

export function listIngredients(
  workspaceId: string,
  query: IngredientQuery,
  signal?: AbortSignal,
): Promise<IngredientPage> {
  return apiFetch(`${base(workspaceId)}/ingredients${queryString(query)}`, { signal });
}

export function getIngredient(
  workspaceId: string,
  id: string,
  signal?: AbortSignal,
): Promise<Ingredient> {
  return apiFetch(`${base(workspaceId)}/ingredients/${encodeURIComponent(id)}`, { signal });
}

export function listIngredientSubstitutes(
  workspaceId: string,
  id: string,
  signal?: AbortSignal,
): Promise<IngredientSubstitutes> {
  return apiFetch(`${base(workspaceId)}/ingredients/${encodeURIComponent(id)}/substitutes`, {
    signal,
  });
}

export function listIngredientRecipes(
  workspaceId: string,
  id: string,
  query: NonNullable<operations['ingredient_recipes']['parameters']['query']>,
  signal?: AbortSignal,
): Promise<IngredientRecipePage> {
  return apiFetch(
    `${base(workspaceId)}/ingredients/${encodeURIComponent(id)}/recipes${queryString(query)}`,
    { signal },
  );
}

export type IngredientEdit = Partial<
  Pick<components['schemas']['IngredientPatch'], 'name' | 'manufacturer' | 'origin' | 'notes'>
>;

/** `ingredient_update`: merge patch with the record version in `If-Match`. */
export function updateIngredient(
  workspaceId: string,
  id: string,
  patch: IngredientEdit,
  version: number,
): Promise<Ingredient> {
  return apiFetch(`${base(workspaceId)}/ingredients/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${version}"`,
  });
}

/** `ingredient_delete`: soft delete with the record version in `If-Match`. */
export function deleteIngredient(workspaceId: string, id: string, version: number): Promise<void> {
  return apiFetch(`${base(workspaceId)}/ingredients/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    ifMatch: `"${version}"`,
  });
}
