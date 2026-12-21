import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type ReportDefinition = components['schemas']['ReportDefinition'];
export type ReportDefinitionList = components['schemas']['ReportDefinitionList'];
export type NewReportRun = components['schemas']['NewReportRun'];
export type ReportRun = components['schemas']['ReportRun'];

/**
 * Options of the report calls.
 * `signal` cancels the request.
 */
export interface ReportRequestOptions {
  signal?: AbortSignal;
}

/**
 * Reads the report definitions that the server owns.
 * The web client defines no report.
 */
export function listReportDefinitions(
  workspaceId: string,
  options: ReportRequestOptions = {},
): Promise<ReportDefinitionList> {
  const { signal } = options;
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/report-definitions`;
  return apiFetch(path, { signal });
}

/**
 * Starts a report run for one definition.
 * The function sends the definition id, the parameter values and the output format.
 * The server queues the run.
 */
export function createReportRun(
  workspaceId: string,
  body: NewReportRun,
  options: ReportRequestOptions & { idempotencyKey?: string } = {},
): Promise<ReportRun> {
  const { signal, idempotencyKey = newUuid() } = options;
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/report-runs`;
  return apiFetch(path, {
    method: 'POST',
    body,
    idempotencyKey,
    signal,
  });
}

/**
 * Reads one report run.
 * The status and the download link come from the server.
 */
export function getReportRun(
  workspaceId: string,
  runId: string,
  options: ReportRequestOptions = {},
): Promise<ReportRun> {
  const { signal } = options;
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/report-runs/${encodeURIComponent(runId)}`;
  return apiFetch(path, { signal });
}
