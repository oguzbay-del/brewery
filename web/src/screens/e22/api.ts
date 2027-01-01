import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type CipRun = components['schemas']['CipRun'];
export type CipRunList = components['schemas']['CipRunList'];
export type CipRunBody = components['schemas']['CipRunBody'];
export type PackagingRun = components['schemas']['PackagingRun'];
export type PackagingRunLine = components['schemas']['PackagingRunLine'];
export type PackagingRunBody = components['schemas']['PackagingRunBody'];
export type Batch = components['schemas']['Batch'];
export type PackageType = components['schemas']['PackageType'];

type CipRunListQuery = NonNullable<operations['cip_log_list']['parameters']['query']>;

/**
 * Supported filters of the CIP run list.
 * The field names come from the generated `cip_log_list` query type.
 * The client does not calculate a result or a duration.
 */
export type CipRunListOptions = Omit<CipRunListQuery, 'workspace' | 'workspace_id'> & {
  signal?: AbortSignal;
};

/**
 * Options of a create call.
 * The server requires the `Idempotency-Key` header on create (ADR-0008 rule 6).
 * The client generates a key when the caller does not pass one.
 */
export interface CreateRunOptions {
  signal?: AbortSignal;
  idempotencyKey?: string;
}

/**
 * Reads one page of CIP runs for a workspace.
 * The function sends only the supported filters.
 * It forwards the abort signal and returns the server page unchanged.
 */
export function listCipRuns(
  workspaceId: string,
  options: CipRunListOptions = {},
): Promise<CipRunList> {
  const { target_id, from, to, signal } = options;
  const params = new URLSearchParams();
  if (target_id !== undefined && target_id !== null) {
    params.set('target_id', target_id);
  }
  if (from !== undefined && from !== null) {
    params.set('from', from);
  }
  if (to !== undefined && to !== null) {
    params.set('to', to);
  }
  const query = params.toString();
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/cip-runs`;
  return apiFetch(query === '' ? path : `${path}?${query}`, { signal });
}

/**
 * Records one CIP run. The server stores the record.
 * The client does not calculate a result.
 */
export function createCipRun(
  workspaceId: string,
  body: CipRunBody,
  options: CreateRunOptions = {},
): Promise<CipRun> {
  const { signal } = options;
  const idempotencyKey = options.idempotencyKey ?? newUuid();
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/cip-runs`;
  return apiFetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': idempotencyKey,
    },
    body,
    signal,
  });
}

/**
 * Opens one packaging run for a batch. The server stores the record.
 * The client does not calculate a volume.
 */
export function createPackagingRun(
  workspaceId: string,
  body: PackagingRunBody,
  options: CreateRunOptions = {},
): Promise<PackagingRun> {
  const { signal } = options;
  const idempotencyKey = options.idempotencyKey ?? newUuid();
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/packaging-runs`;
  return apiFetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': idempotencyKey,
    },
    body,
    signal,
  });
}

/** Reads a packaging run with its totals. */
export function getPackagingRun(workspaceId: string, runId: string): Promise<PackagingRun> {
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/packaging-runs/${encodeURIComponent(runId)}`,
  );
}

/** All batches of the workspace for the packaging form, newest first. */
export async function listBatches(workspaceId: string, signal?: AbortSignal): Promise<Batch[]> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches?limit=200&sort=-id`;
  const items: Batch[] = [];
  let cursor: string | null | undefined;
  do {
    const next = cursor ? `${path}&cursor=${encodeURIComponent(cursor)}` : path;
    const page = await apiFetch<components['schemas']['Page_Batch']>(next, { signal });
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return items;
}

export function listPackageTypes(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<components['schemas']['PackageTypeList']> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/package-types`;
  return apiFetch(path, { signal });
}

/** Adds the number of filled packages to a run. The server calculates the line volume. */
export function createPackagingRunLine(
  workspaceId: string,
  runId: string,
  body: components['schemas']['PackagingRunLineBody'],
  options: CreateRunOptions = {},
): Promise<components['schemas']['PackagingRunLine']> {
  const { signal } = options;
  const idempotencyKey = options.idempotencyKey ?? newUuid();
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/packaging-runs/${encodeURIComponent(runId)}/lines`;
  return apiFetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': idempotencyKey,
    },
    body,
    signal,
  });
}
