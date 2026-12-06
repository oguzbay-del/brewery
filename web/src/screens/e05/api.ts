import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type CorrectionBody = components['schemas']['CorrectionBody'];
export type CorrectionResult = components['schemas']['CorrectionResult'];

export function createStockCorrection(
  workspaceId: string,
  body: CorrectionBody,
  idempotencyKey: string,
): Promise<CorrectionResult> {
  return apiFetch(`/v1/workspaces/${encodeURIComponent(workspaceId)}/stock/corrections`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
