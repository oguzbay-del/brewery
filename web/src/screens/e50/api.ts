import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type StockLot = components['schemas']['StockLot'];
export type RecallContainer = components['schemas']['RecallContainer'];
export type StockLotPage = components['schemas']['Page_StockLot'];
export type RecallContainerPage = components['schemas']['Page_RecallContainer'];
export type LotTrace = components['schemas']['LotTrace'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function findStockLots(workspaceId: string, query: string): Promise<StockLotPage> {
  const params = new URLSearchParams({ q: query, limit: '50' });
  return apiFetch(`${base(workspaceId)}/stock/lots?${params.toString()}`);
}

export function listRecallContainers(
  workspaceId: string,
  lotId: string,
): Promise<RecallContainerPage> {
  return apiFetch(
    `${base(workspaceId)}/recall/lots/${encodeURIComponent(lotId)}/containers?limit=200`,
  );
}

export function getLotTrace(workspaceId: string, lotId: string): Promise<LotTrace> {
  return apiFetch(`${base(workspaceId)}/stock/lots/${encodeURIComponent(lotId)}/trace`);
}
