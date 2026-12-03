import { apiErrorFromResponse } from '../../api/errors';
import { apiFetch } from '../../api/client';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';

export type NewRecipe = components['schemas']['NewRecipe'];
export type Recipe = components['schemas']['Recipe'];
export type VersionInput = components['schemas']['VersionInput'];

export type RecipeLineSections = Pick<
  VersionInput,
  'fermentables' | 'hops' | 'yeasts' | 'miscs' | 'water_additions'
>;

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

function requestUrl(path: string): string {
  return `${apiBaseUrl}${path}`;
}

function newUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.randomUUID) {
    throw new Error('Secure UUID generation is unavailable');
  }
  return cryptoApi.randomUUID();
}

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
  const response = await fetch(
    requestUrl(
      `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    ),
    {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/merge-patch+json',
        'If-Match': etag,
        'X-Request-ID': newUuid(),
      },
      body: JSON.stringify(patch),
      signal,
    },
  );
  if (!response.ok) {
    throw await apiErrorFromResponse(response);
  }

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
