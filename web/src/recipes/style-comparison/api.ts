import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';

export type Style = components['schemas']['Style'];
export type StyleGuide = components['schemas']['StyleGuide'];
export type RecipeStyleValues = components['schemas']['CalculatedFigures'];

interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function guide(value: unknown): value is StyleGuide {
  return (
    record(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.year === null || value.year === undefined || typeof value.year === 'number')
  );
}

function style(value: unknown): value is Style {
  return (
    record(value) &&
    typeof value.id === 'string' &&
    typeof value.guide_id === 'string' &&
    typeof value.name === 'string'
  );
}

function page<T>(value: unknown, item: (candidate: unknown) => candidate is T): value is Page<T> {
  return (
    record(value) &&
    Array.isArray(value.items) &&
    value.items.every(item) &&
    (value.next_cursor === null || typeof value.next_cursor === 'string')
  );
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function isAccessError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

async function listAll<T>(
  path: string,
  item: (candidate: unknown) => candidate is T,
  signal: AbortSignal,
): Promise<T[]> {
  const result: T[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '200' });
    if (cursor !== null) query.set('cursor', cursor);
    const response = await apiFetch<unknown>(`${path}?${query.toString()}`, { signal });
    if (!page(response, item)) throw new Error('Invalid page response');
    result.push(...response.items);
    cursor = response.next_cursor;
  } while (cursor !== null);
  return result;
}

export function listStyleGuides(workspaceId: string, signal: AbortSignal): Promise<StyleGuide[]> {
  return listAll(`${base(workspaceId)}/style-guides`, guide, signal);
}

export function listGuideStyles(
  workspaceId: string,
  guideId: string,
  signal: AbortSignal,
): Promise<Style[]> {
  return listAll(
    `${base(workspaceId)}/style-guides/${encodeURIComponent(guideId)}/styles`,
    style,
    signal,
  );
}

export async function getStyle(
  workspaceId: string,
  styleId: string,
  signal: AbortSignal,
): Promise<Style> {
  const result = await apiFetch<unknown>(
    `${base(workspaceId)}/styles/${encodeURIComponent(styleId)}`,
    { signal },
  );
  if (!style(result)) throw new Error('Invalid style response');
  return result;
}

export async function getRecipeStyleValues(
  workspaceId: string,
  versionId: string,
  signal: AbortSignal,
): Promise<RecipeStyleValues> {
  const result = await apiFetch<unknown>(
    `${base(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    { signal },
  );
  if (!record(result) || !record(result.calc_summary)) {
    throw new Error('Recipe calculation summary is unavailable');
  }
  const values = result.calc_summary;
  if (
    !numberOrNull(values.og_sg ?? null) ||
    !numberOrNull(values.fg_sg ?? null) ||
    !numberOrNull(values.ibu ?? null) ||
    !numberOrNull(values.color_srm ?? null) ||
    !numberOrNull(values.abv_pct ?? null)
  ) {
    throw new Error('Invalid recipe calculation summary');
  }
  return values as RecipeStyleValues;
}
