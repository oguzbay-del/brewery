import { apiFetch } from '../api/client';

export const searchTypes = ['recipe', 'batch', 'ingredient', 'stock'] as const;
export type SearchType = (typeof searchTypes)[number];

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  subtitle?: string | null;
  rank: number;
}

export function searchWorkspace(
  workspaceId: string,
  query: string,
  type: SearchType | 'all',
  signal: AbortSignal,
): Promise<{ items: SearchHit[] }> {
  const params = new URLSearchParams({ q: query });
  if (type !== 'all') params.set('types', type);
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/search?${params}`, {
    signal,
  });
}
