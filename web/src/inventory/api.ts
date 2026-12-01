import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type Totals = components['schemas']['Totals'];
export type LotPage = components['schemas']['Page_StockLot'];
export type IngredientPage = components['schemas']['Page_Ingredient'];
export type Ingredient = components['schemas']['Ingredient'];

export interface LotQuery {
  ingredient_id?: string;
  q?: string;
  negative?: boolean;
  limit?: number;
  cursor?: string;
  sort?: string;
}

export interface IngredientQuery {
  kind?: string;
  source?: string;
  q?: string;
  limit?: number;
  cursor?: string;
  sort?: string;
  updated_since?: string;
  include_deleted?: boolean;
}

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
