import { apiFetch } from '../../api/client';

/** One page of a list endpoint. The trade lists use a cursor. */
export interface TradePage<T> {
  items: T[];
  next_cursor: string | null;
}

/** A purchase item of the trade master data. */
export interface PurchaseItemRecord {
  id: string;
  code: string;
  name: string;
  /** Unit of measure code, for example `kg`. */
  unit: string;
  /** Purchase cost of one unit. The server sends `null` without `cost.view`. */
  unit_cost: string | null;
  /** ISO code of the currency of `unit_cost`. */
  currency: string | null;
  is_active: boolean;
}

/** A warehouse of the workspace. */
export interface WarehouseRecord {
  id: string;
  code: string;
  name: string;
  /** `raw`, `finished`, `byproduct` or `waste`. */
  kind: string;
  is_default: boolean;
  is_active: boolean;
}

/** A finished product card of the workspace. */
export interface FinishedProductRecord {
  id: string;
  sku: string;
  name: string;
  unit: string;
  package_type: string | null;
  is_active: boolean;
}

function collectionPath(workspaceId: string, collection: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/trade/${collection}`;
}

/** Reads the purchase items of a workspace. It needs `purchasing.view`. */
export function listPurchaseItems(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<TradePage<PurchaseItemRecord>> {
  return apiFetch(collectionPath(workspaceId, 'purchase-items'), { method: 'GET', signal });
}

/** Reads the warehouses of a workspace. */
export function listWarehouses(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<TradePage<WarehouseRecord>> {
  return apiFetch(collectionPath(workspaceId, 'warehouses'), { method: 'GET', signal });
}

/** Reads the finished product cards of a workspace. It needs `sales.view`. */
export function listFinishedProducts(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<TradePage<FinishedProductRecord>> {
  return apiFetch(collectionPath(workspaceId, 'finished-products'), { method: 'GET', signal });
}
