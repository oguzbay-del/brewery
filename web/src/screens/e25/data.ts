import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { listBatches, type Batch } from '../../batches/api';
import { listYeastHarvests, type YeastHarvest } from './api';

type Ingredient = components['schemas']['Ingredient'];
type IngredientPage = components['schemas']['Page_Ingredient'];

export interface YeastData {
  harvests: YeastHarvest[];
  batches: Batch[];
  yeasts: Ingredient[];
}

async function allPages<T>(
  read: (cursor: string | undefined) => Promise<{ items: T[]; next_cursor?: string | null }>,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await read(cursor);
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor !== undefined);
  return items;
}

/** The harvests (newest first), the batches and the yeast ingredients of the workspace. */
export async function loadYeastData(workspaceId: string, signal: AbortSignal): Promise<YeastData> {
  const ingredients = `/v1/workspaces/${encodeURIComponent(workspaceId)}/ingredients`;
  const [harvests, batches, yeasts] = await Promise.all([
    allPages((cursor) => listYeastHarvests(workspaceId, { cursor, limit: 200, signal })),
    allPages((cursor) => listBatches(workspaceId, { cursor }, signal)),
    allPages<Ingredient>((cursor) => {
      const after = cursor === undefined ? '' : `&cursor=${encodeURIComponent(cursor)}`;
      return apiFetch<IngredientPage>(`${ingredients}?kind=yeast&limit=200${after}`, { signal });
    }),
  ]);
  return { harvests, batches, yeasts };
}
