import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type YeastHarvest = components['schemas']['YeastHarvest'];
export type YeastHarvestPage = components['schemas']['Page_YeastHarvest'];
export type NewYeastHarvest = components['schemas']['NewYeastHarvest'];

type YeastHarvestListQuery = NonNullable<operations['yeast_harvest_list']['parameters']['query']>;

/**
 * Supported filters for the yeast harvest list.
 * The field names come from the generated `yeast_harvest_list` query type.
 * The client does not calculate a generation limit or a viability value.
 * The client does not infer a strain.
 */
export type YeastHarvestListOptions = Omit<YeastHarvestListQuery, 'workspace' | 'workspace_id'> & {
  signal?: AbortSignal;
};

export interface CreateYeastHarvestOptions {
  signal?: AbortSignal;
  /** The same key for each retry of one harvest. The default is a new key. */
  idempotencyKey?: string;
}

/**
 * Reads one page of yeast harvests for a workspace.
 * The function sends only the supported filters and paging parameters.
 * It forwards the abort signal and returns the server page unchanged.
 */
export function listYeastHarvests(
  workspaceId: string,
  options: YeastHarvestListOptions = {},
): Promise<YeastHarvestPage> {
  const { strain_id, limit, cursor, signal } = options;
  const params = new URLSearchParams();
  if (strain_id !== undefined && strain_id !== null) {
    params.set('strain_id', strain_id);
  }
  if (limit !== undefined) {
    params.set('limit', String(limit));
  }
  if (cursor !== undefined && cursor !== null) {
    params.set('cursor', cursor);
  }
  const query = params.toString();
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/yeast-harvests`;
  return apiFetch(query === '' ? path : `${path}?${query}`, { signal });
}

/**
 * Records one yeast harvest of a batch (`yeast_harvest_create`).
 * The server calculates the generation and keeps the viability value.
 * The function sends the body unchanged and returns the record of the server.
 */
export function createYeastHarvest(
  workspaceId: string,
  batchId: string,
  body: NewYeastHarvest,
  options: CreateYeastHarvestOptions = {},
): Promise<YeastHarvest> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}/yeast-harvests`;
  return apiFetch(path, {
    method: 'POST',
    body,
    idempotencyKey: options.idempotencyKey ?? newUuid(),
    signal: options.signal,
  });
}
