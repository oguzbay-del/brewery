import { apiFetch, apiFetchResponse, newUuid } from '../../api/client';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';

export type NewRecipe = components['schemas']['NewRecipe'];
export type Recipe = components['schemas']['Recipe'];
export type VersionInput = components['schemas']['VersionInput'];

export type RecipeLineSections = Pick<
  VersionInput,
  | 'fermentables'
  | 'hops'
  | 'yeasts'
  | 'miscs'
  | 'water_additions'
  | 'mash_snapshot'
  | 'fermentation_snapshot'
>;

export function newIdempotencyKey(): string {
  return newUuid();
}

export function createRecipe(
  workspaceId: string,
  recipe: NewRecipe,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<Recipe> {
  return apiFetch<Recipe>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/recipes`, {
    method: 'POST',
    body: recipe,
    idempotencyKey,
    signal,
  });
}

export interface DraftUpdateResult {
  body: unknown;
  etag: string;
}

export async function updateRecipeDraft(
  workspaceId: string,
  versionId: string,
  patch: VersionInput,
  etag: string,
  signal?: AbortSignal,
): Promise<DraftUpdateResult> {
  const response = await apiFetchResponse(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    {
      method: 'PATCH',
      body: patch,
      contentType: 'application/merge-patch+json',
      ifMatch: etag,
      signal,
    },
  );

  const updatedEtag = response.headers.get('etag');
  if (!updatedEtag) {
    throw new Error('The recipe draft response did not include an ETag');
  }
  return {
    body: (await response.json()) as unknown,
    etag: updatedEtag,
  };
}

export function calculateRecipeDraft(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return apiFetch<unknown>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/calculate`,
    { method: 'POST', signal },
  );
}
