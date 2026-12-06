import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type BatchDeviationList = components['schemas']['BatchDeviationList'];
export type BatchDeviationListQuery = NonNullable<
  operations['batchdeviation_list']['parameters']['query']
>;

/** Reads the batch deviation list for a batch. */
export function getBatchDeviations(
  workspaceId: string,
  batchId: string,
  query?: BatchDeviationListQuery,
  signal?: AbortSignal,
): Promise<BatchDeviationList> {
  const workspace = encodeURIComponent(workspaceId);
  const batch = encodeURIComponent(batchId);
  const params = new URLSearchParams();
  const status = query?.status;
  if (status !== undefined) params.set('status', status);
  const search = params.toString();
  const path = `/v1/workspaces/${workspace}/batches/${batch}/deviations`;
  return apiFetch(search === '' ? path : `${path}?${search}`, { signal });
}
