import { apiFetch } from '../../api/client';

export interface RecipeVersion {
  id: string;
  number: number;
  status: string;
}

export interface Difference {
  field: string;
  a: unknown;
  b: unknown;
}

export interface LineDifferences {
  added: Record<string, unknown>[];
  removed: Record<string, unknown>[];
  changed: { key: string; fields: Difference[] }[];
}

export interface Comparison {
  a: RecipeVersion & { recipe_id: string };
  b: RecipeVersion & { recipe_id: string };
  fields: Difference[];
  lines: Record<string, LineDifferences>;
  summary: Difference[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function version(value: unknown): value is RecipeVersion {
  return (
    record(value) &&
    typeof value.id === 'string' &&
    typeof value.number === 'number' &&
    typeof value.status === 'string'
  );
}

function differences(value: unknown): value is Difference[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        record(item) && typeof item.field === 'string' && 'a' in item && 'b' in item,
    )
  );
}

function lineDifferences(value: unknown): value is LineDifferences {
  return (
    record(value) &&
    Array.isArray(value.added) &&
    value.added.every(record) &&
    Array.isArray(value.removed) &&
    value.removed.every(record) &&
    Array.isArray(value.changed) &&
    value.changed.every(
      (item: unknown) => record(item) && typeof item.key === 'string' && differences(item.fields),
    )
  );
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export async function listVersions(
  workspaceId: string,
  recipeId: string,
  signal: AbortSignal,
): Promise<RecipeVersion[]> {
  const versions = new Map<string, RecipeVersion>();
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '200' });
    if (cursor) query.set('cursor', cursor);
    const result = await apiFetch<unknown>(
      `${base(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/versions?${query.toString()}`,
      { signal },
    );
    if (
      !record(result) ||
      (result.next_cursor !== null && typeof result.next_cursor !== 'string') ||
      !Array.isArray(result.items) ||
      !result.items.every(version)
    ) {
      throw new Error('Invalid recipe version response');
    }
    for (const item of result.items) versions.set(item.id, item);
    cursor = result.next_cursor;
  } while (cursor !== null);
  return [...versions.values()];
}

export async function compareVersions(
  workspaceId: string,
  a: string,
  b: string,
  signal: AbortSignal,
): Promise<Comparison> {
  const result = await apiFetch<unknown>(
    `${base(workspaceId)}/recipe-versions/${encodeURIComponent(a)}/compare/${encodeURIComponent(b)}`,
    { signal },
  );
  if (
    !record(result) ||
    !version(result.a) ||
    !record(result.a) ||
    typeof result.a.recipe_id !== 'string' ||
    result.a.id !== a ||
    !version(result.b) ||
    !record(result.b) ||
    typeof result.b.recipe_id !== 'string' ||
    result.b.id !== b ||
    !differences(result.fields) ||
    !record(result.lines) ||
    !Object.values(result.lines).every(lineDifferences) ||
    !differences(result.summary)
  ) {
    throw new Error('Invalid recipe comparison response');
  }
  return result as unknown as Comparison;
}
