import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type YeastStarterRequest = components['schemas']['YeastStarterRequest'];
export type YeastStarterPlan = components['schemas']['YeastStarterPlan'];
export type StarterMethod = components['schemas']['StarterMethod'];
export type Ingredient = components['schemas']['Ingredient'];
export type IngredientPage = components['schemas']['Page_Ingredient'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

/** The yeast ingredients of the workspace, sorted by name (`ingredient_list`, kind `yeast`). */
export function listYeasts(workspaceId: string, signal?: AbortSignal): Promise<IngredientPage> {
  return apiFetch(`${base(workspaceId)}/ingredients?kind=yeast&limit=200`, { signal });
}

/**
 * `yeast_starter_calculate`: the engine on the server calculates viability, the cells needed
 * and the starter steps. The web app sends the inputs and shows the answer only.
 */
export function calculateYeastStarter(
  workspaceId: string,
  body: YeastStarterRequest,
): Promise<YeastStarterPlan> {
  return apiFetch(`${base(workspaceId)}/yeast-starters/calculate`, { method: 'POST', body });
}
