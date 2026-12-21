import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type NewExport = components['schemas']['NewExport'];
export type ExportJob = components['schemas']['ExportJob'];

/** What an export holds (`export_create` scope). */
export type ExportScope = 'recipe' | 'batch' | 'workspace';

/** Formats the server accepts per scope (`export_create`). */
export const EXPORT_FORMATS: Record<ExportScope, readonly string[]> = {
  recipe: ['beerxml', 'beerjson', 'json'],
  batch: ['csv', 'json', 'zip'],
  workspace: ['zip'],
};

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/exports`;
}

/** Queues an export job. The worker writes the file. */
export function createExport(
  workspaceId: string,
  body: NewExport,
  signal?: AbortSignal,
): Promise<ExportJob> {
  return apiFetch(base(workspaceId), { method: 'POST', body, signal });
}

/** Reads an export job; a finished job has a download link. */
export function getExport(
  workspaceId: string,
  exportId: string,
  signal?: AbortSignal,
): Promise<ExportJob> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(exportId)}`, { signal });
}

/** A job that the worker will not change again. */
export function isFinished(job: ExportJob): boolean {
  return job.status === 'done' || job.status === 'failed' || job.status === 'expired';
}
