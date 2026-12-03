import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Equipment = components['schemas']['Equipment'];
export type Style = components['schemas']['Page_Style']['items'][number];
export type StyleGuide = components['schemas']['Page_StyleGuide']['items'][number];

export interface RecipeWizardOptions {
  equipment: Equipment[];
  styleGuides: StyleGuide[];
  styles: Style[];
}

type Page<T> = {
  items: T[];
  next_cursor?: string | null;
};

function workspacePath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

function pageUrl(path: string, cursor?: string): string {
  const query = new URLSearchParams({ limit: '200', sort: 'name' });
  if (cursor) query.set('cursor', cursor);
  return `${path}?${query.toString()}`;
}

async function listAll<T>(path: string, signal: AbortSignal): Promise<T[]> {
  const items: T[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  do {
    const page = await apiFetch<Page<T>>(pageUrl(path, cursor), { signal });
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
    if (cursor && seenCursors.has(cursor)) {
      throw new Error('The API returned a repeated page cursor.');
    }
    if (cursor) seenCursors.add(cursor);
  } while (cursor);

  return items;
}

export async function listRecipeWizardOptions(
  workspaceId: string,
  signal: AbortSignal,
): Promise<RecipeWizardOptions> {
  const base = workspacePath(workspaceId);
  const [equipment, styleGuides, styles] = await Promise.all([
    listAll<Equipment>(`${base}/equipment`, signal),
    listAll<StyleGuide>(`${base}/style-guides`, signal),
    listAll<Style>(`${base}/styles`, signal),
  ]);
  return { equipment, styleGuides, styles };
}
