import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Batch = components['schemas']['Batch'];
export type NewBatch = components['schemas']['NewBatch'];
export type ShoppingResult = components['schemas']['ShoppingResult'];
export type RecipeVersion = { id: string; number: number; status: string };

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export async function listVersions(
  workspaceId: string,
  recipeId: string,
  signal: AbortSignal,
): Promise<RecipeVersion[]> {
  const result = await apiFetch<unknown>(
    `${base(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/versions`,
    { signal },
  );
  if (
    typeof result !== 'object' ||
    result === null ||
    !('items' in result) ||
    !('next_cursor' in result) ||
    result.next_cursor !== null ||
    !Array.isArray(result.items) ||
    !result.items.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        typeof item.id === 'string' &&
        'number' in item &&
        typeof item.number === 'number' &&
        'status' in item &&
        typeof item.status === 'string',
    )
  ) {
    throw new Error('Invalid recipe version response');
  }
  return result.items as RecipeVersion[];
}

export function createBatch(
  workspaceId: string,
  body: NewBatch,
  idempotencyKey: string,
): Promise<Batch> {
  return apiFetch(`${base(workspaceId)}/batches`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

/**
 * `shopping_from_recipe`: the server scales the recipe amounts to the batch volume and subtracts
 * the stock on hand. An empty volume keeps the volume of the recipe.
 */
export function shoppingFromRecipe(
  workspaceId: string,
  recipeVersionId: string,
  batchVolumeL: number | undefined,
): Promise<ShoppingResult> {
  return apiFetch(`${base(workspaceId)}/shopping-list/from-recipe`, {
    method: 'POST',
    body: {
      recipe_version_id: recipeVersionId,
      ...(batchVolumeL === undefined ? {} : { batch_volume_l: batchVolumeL }),
    },
    idempotencyKey: crypto.randomUUID(),
  });
}
