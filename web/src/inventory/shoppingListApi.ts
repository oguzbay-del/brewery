import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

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

export function updateShoppingItem(
  workspaceId: string,
  itemId: string,
  checked: boolean,
  version: number,
): Promise<ShoppingItem> {
  return apiFetch<ShoppingItem>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/shopping-list/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      body: { checked },
      contentType: 'application/merge-patch+json',
      ifMatch: `"${version}"`,
    },
  );
}
