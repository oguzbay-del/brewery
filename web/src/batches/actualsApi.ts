import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../api/client';
import { listLots } from '../inventory/api';

export type Actual = components['schemas']['Actual'];
export type DeductionResult = components['schemas']['DeductionResult'];
export type StockLot = components['schemas']['StockLot'];
export type BatchRecord = components['schemas']['Batch'];
export type ActualLineKind = 'fermentable' | 'hop' | 'yeast' | 'misc';

function batchPath(workspaceId: string, batchId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}`;
}

export function getBatchRecord(workspaceId: string, batchId: string, signal?: AbortSignal) {
  return apiFetch<BatchRecord>(batchPath(workspaceId, batchId), { signal });
}

export function listActuals(workspaceId: string, batchId: string, signal?: AbortSignal) {
  return apiFetch<{ items: Actual[] }>(`${batchPath(workspaceId, batchId)}/actuals`, { signal });
}

/** The server replaces the notes of the line, so the caller sends the stored notes again. */
export function putActual(
  workspaceId: string,
  batchId: string,
  lineKind: ActualLineKind,
  lineId: string,
  amountKg: number,
  notes?: string | null,
) {
  const line = `${encodeURIComponent(lineKind)}/${encodeURIComponent(lineId)}`;
  return apiFetch<Actual>(`${batchPath(workspaceId, batchId)}/actuals/${line}`, {
    method: 'PUT',
    body: { actual_amount_kg: amountKg, ...(notes ? { notes } : {}) },
  });
}

export function deductStock(workspaceId: string, batchId: string, idempotencyKey = newUuid()) {
  return apiFetch<DeductionResult>(`${batchPath(workspaceId, batchId)}/stock-deduction`, {
    method: 'POST',
    idempotencyKey,
  });
}

/** A movement has only its lot. This reads lot pages until it has each lot of `lotIds`. */
export async function findLots(workspaceId: string, lotIds: string[]) {
  const wanted = new Set(lotIds);
  const found = new Map<string, StockLot>();
  let cursor: string | undefined;
  while (wanted.size > 0) {
    const page = await listLots(workspaceId, { limit: 200, ...(cursor ? { cursor } : {}) });
    for (const lot of page.items) {
      if (wanted.delete(lot.id)) found.set(lot.id, lot);
    }
    if (!page.next_cursor || page.next_cursor === cursor) break;
    cursor = page.next_cursor;
  }
  return found;
}
