import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type StockLot = components['schemas']['StockLot'];
export type StockReceipt = components['schemas']['Receipt'];
export type StockMovementInput = components['schemas']['MoveBody'];
export type StockMovementResult = components['schemas']['MovementResult'];
export type StockWarning = components['schemas']['StockWarning'];
export type StockUnit = 'kg' | 'l' | 'count';

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/stock`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStockLot(value: unknown): value is StockLot {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.ingredient_id === 'string' &&
    typeof value.ingredient_name === 'string' &&
    typeof value.lot_code === 'string' &&
    typeof value.unit === 'string' &&
    typeof value.quantity === 'number'
  );
}

export async function listStockLots(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<StockLot[]> {
  const lots: StockLot[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;

  do {
    const query = new URLSearchParams({ limit: '100' });
    if (cursor !== null) query.set('cursor', cursor);
    const page: unknown = await apiFetch(`${base(workspaceId)}/lots?${query}`, { signal });
    if (
      !isRecord(page) ||
      !Array.isArray(page.items) ||
      !page.items.every(isStockLot) ||
      !(page.next_cursor === null || typeof page.next_cursor === 'string')
    ) {
      throw new Error('Invalid stock lot response');
    }

    lots.push(...page.items);
    cursor = page.next_cursor;
    if (cursor !== null) {
      if (seenCursors.has(cursor)) throw new Error('Invalid stock lot cursor');
      seenCursors.add(cursor);
    }
  } while (cursor !== null);

  return lots;
}

export function receiveStock(
  workspaceId: string,
  body: StockReceipt,
  idempotencyKey: string,
): Promise<StockMovementResult> {
  return apiFetch(`${base(workspaceId)}/receipts`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

export function countStock(
  workspaceId: string,
  lotId: string,
  countedQuantity: number,
  idempotencyKey: string,
): Promise<StockMovementResult> {
  const body: StockMovementInput = { kind: 'count', counted_quantity: countedQuantity };
  return apiFetch(`${base(workspaceId)}/lots/${encodeURIComponent(lotId)}/movements`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

/** The parts of a stock answer that the forms show. */
export type StockWriteResult = Pick<StockMovementResult, 'movement' | 'warnings'>;

/** `stock_correction_create`: a signed difference or the correct amount, with a reason. */
export async function correctStock(
  workspaceId: string,
  body: components['schemas']['CorrectionBody'],
  idempotencyKey: string,
): Promise<StockWriteResult> {
  const result = await apiFetch<components['schemas']['CorrectionResult']>(
    `${base(workspaceId)}/corrections`,
    { method: 'POST', body, idempotencyKey },
  );
  return {
    movement: result.movement,
    warnings: result.negative_stock ? [result.negative_stock] : [],
  };
}
