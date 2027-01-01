import { apiFetch } from '../api/client';

export const searchTypes = [
  'recipe',
  'batch',
  'ingredient',
  'stock',
  'customer',
  'supplier',
  'sales_order',
  'purchase_order',
  'shipment',
  'finished_lot',
] as const;
export type SearchType = (typeof searchTypes)[number];

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  subtitle?: string | null;
  rank: number;
}

export interface SearchResults {
  items: SearchHit[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSearchType(value: unknown): value is SearchType {
  return typeof value === 'string' && searchTypes.some((type) => type === value);
}

/** Library ids come from `md5()::uuid`: they have no RFC version or variant bits. */
function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function parseSearchResults(value: unknown): SearchResults {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new TypeError('Invalid search response');
  }
  const items = value.items.map((item, index) => {
    if (
      !isRecord(item) ||
      !isSearchType(item.type) ||
      !isUuid(item.id) ||
      typeof item.title !== 'string' ||
      !item.title ||
      (item.subtitle !== undefined &&
        item.subtitle !== null &&
        typeof item.subtitle !== 'string') ||
      typeof item.rank !== 'number' ||
      !Number.isFinite(item.rank)
    ) {
      throw new TypeError(`Invalid search result at index ${index}`);
    }
    return {
      type: item.type,
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      rank: item.rank,
    };
  });
  return { items };
}

export async function searchWorkspace(
  workspaceId: string,
  query: string,
  type: SearchType | 'all',
  signal: AbortSignal,
): Promise<SearchResults> {
  const params = new URLSearchParams({ q: query });
  if (type !== 'all') params.set('types', type);
  const response = await apiFetch<unknown>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/search?${params}`,
    {
      signal,
    },
  );
  return parseSearchResults(response);
}
