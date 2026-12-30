import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

/** One page of a list endpoint. The trade lists use a cursor. */
export interface TradePage<T> {
  items: T[];
  next_cursor: string | null;
}

export type PurchaseItemRecord = components['schemas']['PurchaseItem'];
export type WarehouseRecord = components['schemas']['Warehouse'];
export type FinishedProductRecord = components['schemas']['FinishedProduct'];

/** Reads all pages of a list, because the search of the screens runs in the browser. */
async function readAll<T>(
  workspaceId: string,
  collection: string,
  signal?: AbortSignal,
): Promise<TradePage<T>> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/${collection}?limit=200`;
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const page: TradePage<T> = await apiFetch(
      cursor === null ? path : `${path}&cursor=${encodeURIComponent(cursor)}`,
      { method: 'GET', signal },
    );
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return { items, next_cursor: null };
}

/** Reads the purchase items of a workspace. It needs `purchasing.view`. */
export function listPurchaseItems(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<TradePage<PurchaseItemRecord>> {
  return readAll(workspaceId, 'purchase-items', signal);
}

/** Reads the warehouses of a workspace. It needs `purchasing.view`. */
export function listWarehouses(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<TradePage<WarehouseRecord>> {
  return readAll(workspaceId, 'warehouses', signal);
}

/** Reads the finished product cards of a workspace. It needs `sales.view`. */
export function listFinishedProducts(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<TradePage<FinishedProductRecord>> {
  return readAll(workspaceId, 'finished-products', signal);
}
