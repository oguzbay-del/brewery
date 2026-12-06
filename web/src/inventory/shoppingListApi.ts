import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';
import { apiErrorFromResponse } from '../api/errors';

export type ShoppingPage = components['schemas']['Page_ShoppingItem'];
export type ShoppingItem = components['schemas']['ShoppingItem'];

export function listShoppingItems(
  workspaceId: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<ShoppingPage> {
  const query = new URLSearchParams();
  if (cursor) query.set('cursor', cursor);
  const suffix = query.size ? `?${query.toString()}` : '';
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/shopping-list${suffix}`, {
    signal,
  });
}

export async function updateShoppingItem(
  workspaceId: string,
  itemId: string,
  checked: boolean,
  version: number,
): Promise<ShoppingItem> {
  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  const headers = new Headers({
    Accept: 'application/json',
    'Content-Type': 'application/merge-patch+json',
    'If-Match': `"${version}"`,
  });
  const requestId = globalThis.crypto?.randomUUID?.();
  if (requestId) headers.set('X-Request-ID', requestId);
  const response = await fetch(
    `${apiBase}/v1/workspaces/${encodeURIComponent(workspaceId)}/shopping-list/${encodeURIComponent(itemId)}`,
    { method: 'PATCH', credentials: 'include', headers, body: JSON.stringify({ checked }) },
  );
  if (!response.ok) throw await apiErrorFromResponse(response);
  return (await response.json()) as ShoppingItem;
}
