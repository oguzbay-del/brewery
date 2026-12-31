import type { components, operations } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

type Schemas = components['schemas'];
export type Supplier = Schemas['Supplier'];
export type NewSupplier = Schemas['NewSupplier'];
export type SupplierPrice = Schemas['SupplierPrice'];
export type NewSupplierPrice = Schemas['NewSupplierPrice'];
export type SupplierDocument = Schemas['SupplierDocument'];
export type NewSupplierDocument = Schemas['NewSupplierDocument'];
export type PurchaseItem = Schemas['PurchaseItem'];
export type NewPurchaseItem = Schemas['NewPurchaseItem'];
export type Warehouse = Schemas['Warehouse'];
export type NewWarehouse = Schemas['NewWarehouse'];
export type FinishedProduct = Schemas['FinishedProduct'];
export type NewFinishedProduct = Schemas['NewFinishedProduct'];
export type PurchaseOrder = Schemas['PurchaseOrder'];
export type NewPurchaseOrder = Schemas['NewPurchaseOrder'];
export type OrderStatusAction = Schemas['OrderStatusAction'];
export type OrderDecision = Schemas['OrderDecision'];
export type ApprovalSettings = Schemas['ApprovalSettings'];
export type ExpectedOrder = Schemas['ExpectedOrder'];
export type NewReceipt = Schemas['NewReceipt'];
export type NewReversal = Schemas['NewReversal'];
export type ReceiptLine = Schemas['ReceiptLine'];

/**
 * The answer of the `goodsreceipt_*` operations. The contract has one schema name, `Receipt`,
 * for two server types, and the generated type is the body of the older stock receipt. These
 * fields come from the server type (`receiving.rs`) and from the example in the contract.
 */
export interface GoodsReceipt {
  id: string;
  order_id: string;
  client_receipt_id: string | null;
  warehouse_id: string | null;
  received_at: string;
  notes: string | null;
  lines: ReceiptLine[];
}

export interface Page<T> {
  items: T[];
  next_cursor?: string | null;
}

type Query<Name extends keyof operations> = NonNullable<
  operations[Name]['parameters']['query' & keyof operations[Name]['parameters']]
>;
export type SupplierQuery = Query<'supplier_list'>;
export type CardQuery = Query<'purchaseitem_list'>;
export type OrderQuery = Query<'purchaseorder_list'>;

function path(workspaceId: string, ...parts: string[]): string {
  return ['/v1/workspaces', encodeURIComponent(workspaceId), 'trade']
    .concat(parts.map((part) => encodeURIComponent(part)))
    .join('/');
}

function withQuery(url: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${url}?${text}` : url;
}

/** The server refuses a create, a receipt or a reversal without `Idempotency-Key`. */
function create<T>(url: string, body: unknown, idempotencyKey: string): Promise<T> {
  return apiFetch(url, { method: 'POST', body, idempotencyKey });
}

/** Merge patch with the record version in `If-Match`. */
function patch<T>(url: string, body: object, version: number): Promise<T> {
  return apiFetch(url, {
    method: 'PATCH',
    body,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${version}"`,
  });
}

/** Reads every page of a list, for the options of a form. */
export async function readAll<T>(load: (cursor?: string) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await load(cursor);
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
    if (cursor !== undefined) {
      if (seen.has(cursor)) throw new Error('Repeated cursor');
      seen.add(cursor);
    }
  } while (cursor !== undefined);
  return items;
}

// --- suppliers -----------------------------------------------------------------------------

export function listSuppliers(ws: string, query: SupplierQuery, signal?: AbortSignal) {
  return apiFetch<Page<Supplier>>(withQuery(path(ws, 'suppliers'), query), { signal });
}

export function getSupplier(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<Supplier>(path(ws, 'suppliers', id), { signal });
}

export function createSupplier(ws: string, body: NewSupplier, key: string) {
  return create<Supplier>(path(ws, 'suppliers'), body, key);
}

export function updateSupplier(ws: string, before: Supplier, body: Partial<NewSupplier>) {
  return patch<Supplier>(path(ws, 'suppliers', before.id), body, before.version);
}

export function listSupplierPrices(
  ws: string,
  supplierId: string,
  query: Query<'supplierprice_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<SupplierPrice>>(
    withQuery(path(ws, 'suppliers', supplierId, 'prices'), query),
    { signal },
  );
}

export function createSupplierPrice(
  ws: string,
  supplierId: string,
  body: NewSupplierPrice,
  key: string,
) {
  return create<SupplierPrice>(path(ws, 'suppliers', supplierId, 'prices'), body, key);
}

export function listSupplierDocuments(ws: string, supplierId: string, signal?: AbortSignal) {
  return apiFetch<SupplierDocument[]>(path(ws, 'suppliers', supplierId, 'documents'), { signal });
}

export function createSupplierDocument(
  ws: string,
  supplierId: string,
  body: NewSupplierDocument,
  key: string,
) {
  return create<SupplierDocument>(path(ws, 'suppliers', supplierId, 'documents'), body, key);
}

/** Expired documents and documents that expire in the period of the server (30 days). */
export function listExpiringDocuments(ws: string, signal?: AbortSignal) {
  return apiFetch<SupplierDocument[]>(path(ws, 'supplier-documents'), { signal });
}

// --- cards ---------------------------------------------------------------------------------

export function listItems(ws: string, query: CardQuery, signal?: AbortSignal) {
  return apiFetch<Page<PurchaseItem>>(withQuery(path(ws, 'purchase-items'), query), { signal });
}

export function createItem(ws: string, body: NewPurchaseItem, key: string) {
  return create<PurchaseItem>(path(ws, 'purchase-items'), body, key);
}

export function updateItem(ws: string, before: PurchaseItem, body: Partial<NewPurchaseItem>) {
  return patch<PurchaseItem>(path(ws, 'purchase-items', before.id), body, before.version);
}

export function listItemPrices(ws: string, itemId: string, signal?: AbortSignal) {
  return apiFetch<SupplierPrice[]>(path(ws, 'purchase-items', itemId, 'prices'), { signal });
}

export function listWarehouses(ws: string, query: CardQuery, signal?: AbortSignal) {
  return apiFetch<Page<Warehouse>>(withQuery(path(ws, 'warehouses'), query), { signal });
}

export function createWarehouse(ws: string, body: NewWarehouse, key: string) {
  return create<Warehouse>(path(ws, 'warehouses'), body, key);
}

export function updateWarehouse(ws: string, before: Warehouse, body: Partial<NewWarehouse>) {
  return patch<Warehouse>(path(ws, 'warehouses', before.id), body, before.version);
}

export function listProducts(ws: string, query: CardQuery, signal?: AbortSignal) {
  return apiFetch<Page<FinishedProduct>>(withQuery(path(ws, 'finished-products'), query), {
    signal,
  });
}

export function createProduct(ws: string, body: NewFinishedProduct, key: string) {
  return create<FinishedProduct>(path(ws, 'finished-products'), body, key);
}

export function updateProduct(
  ws: string,
  before: FinishedProduct,
  body: Partial<NewFinishedProduct>,
) {
  return patch<FinishedProduct>(path(ws, 'finished-products', before.id), body, before.version);
}

// --- purchase orders -----------------------------------------------------------------------

export function listOrders(ws: string, query: OrderQuery, signal?: AbortSignal) {
  return apiFetch<Page<PurchaseOrder>>(withQuery(path(ws, 'purchase-orders'), query), { signal });
}

export function getOrder(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<PurchaseOrder>(path(ws, 'purchase-orders', id), { signal });
}

export function createOrder(ws: string, body: NewPurchaseOrder, key: string) {
  return create<PurchaseOrder>(path(ws, 'purchase-orders'), body, key);
}

export function updateOrder(ws: string, before: PurchaseOrder, body: Partial<NewPurchaseOrder>) {
  return patch<PurchaseOrder>(path(ws, 'purchase-orders', before.id), body, before.version);
}

export function stepOrder(ws: string, before: PurchaseOrder, body: OrderStatusAction) {
  return apiFetch<PurchaseOrder>(path(ws, 'purchase-orders', before.id, 'status'), {
    method: 'POST',
    body,
    ifMatch: `"${before.version}"`,
  });
}

export function decideOrder(ws: string, before: PurchaseOrder, body: OrderDecision) {
  return apiFetch<PurchaseOrder>(path(ws, 'purchase-orders', before.id, 'decision'), {
    method: 'POST',
    body,
    ifMatch: `"${before.version}"`,
  });
}

/** `null` while every order needs approval. */
export function getApprovalSettings(ws: string, signal?: AbortSignal) {
  return apiFetch<ApprovalSettings | null>(path(ws, 'purchase-approval-settings'), { signal });
}

export function setApprovalSettings(ws: string, body: ApprovalSettings) {
  return apiFetch<ApprovalSettings>(path(ws, 'purchase-approval-settings'), {
    method: 'POST',
    body,
  });
}

// --- receiving -----------------------------------------------------------------------------

export function listOpenOrders(ws: string, signal?: AbortSignal) {
  return apiFetch<ExpectedOrder[]>(path(ws, 'receiving', 'open-orders'), { signal });
}

export function listReceipts(ws: string, orderId?: string, signal?: AbortSignal) {
  return apiFetch<GoodsReceipt[]>(withQuery(path(ws, 'receipts'), { order_id: orderId }), {
    signal,
  });
}

export function createReceipt(ws: string, body: NewReceipt, key: string) {
  return create<GoodsReceipt>(path(ws, 'receipts'), body, key);
}

export function reverseReceipt(ws: string, receiptId: string, body: NewReversal, key: string) {
  return create<GoodsReceipt>(path(ws, 'receipts', receiptId, 'reversals'), body, key);
}
