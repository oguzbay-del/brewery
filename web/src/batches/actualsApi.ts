import { apiFetch } from '../api/client';

export interface ActualLine {
  line_kind: string;
  line_id: string;
  label: string | null;
  planned_amount: number;
  actual_amount: number | null;
  unit: string;
  deviation: number | null;
  deviation_record_id: string | null;
}

export interface ActualsResponse {
  batch_id: string;
  lines: ActualLine[];
}

export interface DeviationRecord {
  id: string;
  line_kind: string;
  line_id: string;
  percent: number;
}

export interface PutActualResponse {
  line: ActualLine;
  deviation_record: DeviationRecord | null;
}

export interface StockMovement {
  stock_item_id: string;
  name: string | null;
  quantity: number;
  unit: string;
}

export interface StockSkippedLine {
  line_kind: string;
  line_id: string;
  label: string | null;
  reason: string;
}

export interface StockWarning {
  code: string;
  stock_item_id: string | null;
  message: string | null;
}

export interface StockDeductionResponse {
  deduction_id: string;
  movements: StockMovement[];
  skipped: StockSkippedLine[];
  warnings: StockWarning[];
}

function batchBase(workspaceId: string, batchId: string): string {
  const workspace = encodeURIComponent(workspaceId);
  const batch = encodeURIComponent(batchId);
  return `/v1/workspaces/${workspace}/batches/${batch}`;
}

export function newIdempotencyKey(): string {
  const source = globalThis.crypto;
  if (source !== undefined && typeof source.randomUUID === 'function') {
    return source.randomUUID();
  }
  return `deduct-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function listActuals(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<ActualsResponse> {
  return apiFetch<ActualsResponse>(`${batchBase(workspaceId, batchId)}/actuals`, {
    method: 'GET',
    signal,
  });
}

export function putActual(
  workspaceId: string,
  batchId: string,
  lineKind: string,
  lineId: string,
  actualAmount: number,
): Promise<PutActualResponse> {
  const path = `${batchBase(workspaceId, batchId)}/actuals/${encodeURIComponent(
    lineKind,
  )}/${encodeURIComponent(lineId)}`;
  return apiFetch<PutActualResponse>(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actual_amount: actualAmount }),
  });
}

export function deductStock(
  workspaceId: string,
  batchId: string,
  idempotencyKey: string,
): Promise<StockDeductionResponse> {
  return apiFetch<StockDeductionResponse>(`${batchBase(workspaceId, batchId)}/stock-deduction`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({}),
  });
}
