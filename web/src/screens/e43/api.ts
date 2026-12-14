import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type BatchDeviation = components['schemas']['BatchDeviation'];
export type BatchDeviationList = components['schemas']['BatchDeviationList'];
export type BatchDeviationListQuery = NonNullable<
  operations['batchdeviation_list']['parameters']['query']
>;
export type NewBatchDeviation = components['schemas']['NewBatchDeviation'];
export type BatchDeviationPatch = components['schemas']['BatchDeviationPatch'];

/** Builds the deviation path of a batch. */
function deviationsPath(workspaceId: string, batchId: string): string {
  const workspace = encodeURIComponent(workspaceId);
  const batch = encodeURIComponent(batchId);
  return `/v1/workspaces/${workspace}/batches/${batch}/deviations`;
}

/** Reads the batch deviation list for a batch. */
export function getBatchDeviations(
  workspaceId: string,
  batchId: string,
  query?: BatchDeviationListQuery,
  signal?: AbortSignal,
): Promise<BatchDeviationList> {
  const params = new URLSearchParams();
  const status = query?.status;
  if (status !== undefined) params.set('status', status);
  const search = params.toString();
  const path = deviationsPath(workspaceId, batchId);
  return apiFetch(search === '' ? path : `${path}?${search}`, { signal });
}

/** Records a manual deviation on a batch. The server sets the status and the figures. */
export function createBatchDeviation(
  workspaceId: string,
  batchId: string,
  body: NewBatchDeviation,
  signal?: AbortSignal,
): Promise<BatchDeviation> {
  return apiFetch(deviationsPath(workspaceId, batchId), { method: 'POST', body, signal });
}

/** Changes the status or the note of a deviation. The server decides pass or fail. */
export function updateBatchDeviation(
  workspaceId: string,
  batchId: string,
  deviationId: string,
  body: BatchDeviationPatch,
  signal?: AbortSignal,
): Promise<BatchDeviation> {
  const deviation = encodeURIComponent(deviationId);
  return apiFetch(`${deviationsPath(workspaceId, batchId)}/${deviation}`, {
    method: 'PATCH',
    body,
    signal,
  });
}
