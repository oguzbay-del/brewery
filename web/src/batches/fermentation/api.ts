import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Measurement = components['schemas']['Measurement'];
export type NewMeasurement = components['schemas']['NewMeasurement'];
export type MeasurementPage = components['schemas']['Page_Measurement'];
export type MeasurementKind = 'sg' | 'temp_c' | 'ph';

function base(workspaceId: string, batchId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}/measurements`;
}

export function listMeasurements(
  workspaceId: string,
  batchId: string,
  query: { kind: MeasurementKind; cursor?: string },
  signal?: AbortSignal,
): Promise<MeasurementPage> {
  const params = new URLSearchParams({ limit: '200', sort: 'measured_at' });
  params.set('kind', query.kind);
  if (query.cursor) params.set('cursor', query.cursor);
  return apiFetch(`${base(workspaceId, batchId)}?${params.toString()}`, { signal });
}

export function createMeasurement(
  workspaceId: string,
  batchId: string,
  measurement: NewMeasurement,
  signal?: AbortSignal,
): Promise<unknown> {
  return createMeasurements(workspaceId, batchId, [measurement], signal);
}

/** Sends more than one measurement in one request (`measurement_create`). */
export function createMeasurements(
  workspaceId: string,
  batchId: string,
  items: NewMeasurement[],
  signal?: AbortSignal,
): Promise<unknown> {
  return apiFetch(base(workspaceId, batchId), { method: 'POST', body: { items }, signal });
}
