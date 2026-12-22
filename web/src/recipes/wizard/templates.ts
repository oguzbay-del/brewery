import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import type { Recipe } from '../draft/api';

export type RecipeTemplateSummary = components['schemas']['RecipeTemplateSummary'];
export type TemplatePage = components['schemas']['Page_RecipeTemplateSummary'];
export type CopyTemplate = components['schemas']['CopyTemplate'];

/** Page size of the template list. */
export const TEMPLATE_PAGE_SIZE = 50;

function templatesPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-templates`;
}

/** One page of the built-in recipe templates, filtered by text in the name (E01, T3.11). */
export function listRecipeTemplates(
  workspaceId: string,
  query: { q?: string; cursor?: string },
  signal?: AbortSignal,
): Promise<TemplatePage> {
  const params = new URLSearchParams({ limit: String(TEMPLATE_PAGE_SIZE), sort: 'name' });
  const q = query.q?.trim();
  if (q) params.set('q', q);
  if (query.cursor) params.set('cursor', query.cursor);
  return apiFetch<TemplatePage>(`${templatesPath(workspaceId)}?${params.toString()}`, { signal });
}

/** Copies a template into the workspace: the server makes a normal draft recipe. */
export function copyRecipeTemplate(
  workspaceId: string,
  templateId: string,
  idempotencyKey: string,
  body: CopyTemplate = {},
  signal?: AbortSignal,
): Promise<Recipe> {
  return apiFetch<Recipe>(`${templatesPath(workspaceId)}/${encodeURIComponent(templateId)}/copy`, {
    method: 'POST',
    body,
    idempotencyKey,
    signal,
  });
}
