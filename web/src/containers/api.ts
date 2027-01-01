import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, apiFetchBlob } from '../api/client';

export type Container = components['schemas']['Container'];
export type ContainerList = components['schemas']['ContainerList'];
export type ContainerDetail = components['schemas']['ContainerDetail'];
export type ContainerEvent = components['schemas']['ContainerEvent'];
export type PackageType = components['schemas']['PackageType'];
export type ScanResolution = components['schemas']['ScanResolution'];
export type KegMaintenance = components['schemas']['KegMaintenance'];
/** The fields of the card that `container_update` takes. */
export type ContainerCard = Pick<Container, 'connection_type' | 'ownership' | 'purchased_on'>;
export type PaperSize = 'a4' | 'letter';

export const CONTAINER_STATUSES = [
  'clean',
  'filled',
  'out',
  'dirty',
  'maintenance',
  'retired',
] as const;

export const CONNECTION_TYPES = [
  'a',
  'd',
  'g',
  'm',
  's',
  'u',
  'ball_lock',
  'pin_lock',
  'other',
] as const;
export const OWNERSHIPS = ['own', 'leased', 'customer'] as const;
export const MAINTENANCE_KINDS = ['inspection', 'repair', 'part_replacement', 'other'] as const;

const base = (workspaceId: string): string => `/v1/workspaces/${encodeURIComponent(workspaceId)}`;

export function listContainers(
  workspaceId: string,
  query: { status?: string; cursor?: string | null },
  signal?: AbortSignal,
): Promise<ContainerList> {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.cursor) params.set('cursor', query.cursor);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return apiFetch<ContainerList>(`${base(workspaceId)}/containers${suffix}`, { signal });
}

export function getContainer(
  workspaceId: string,
  id: string,
  signal?: AbortSignal,
): Promise<ContainerDetail> {
  return apiFetch<ContainerDetail>(`${base(workspaceId)}/containers/${encodeURIComponent(id)}`, {
    signal,
  });
}

export function listPackageTypes(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<{ items: PackageType[] }> {
  return apiFetch(`${base(workspaceId)}/package-types`, { signal });
}

/**
 * `scan_resolve`: the target of a scanned QR code (a container, a vessel or a stock lot).
 * The server decides the actions that the caller may do on the target.
 */
export function scanResolve(workspaceId: string, code: string): Promise<ScanResolution> {
  return apiFetch<ScanResolution>(`${base(workspaceId)}/scan/resolve`, {
    method: 'POST',
    body: { code },
  });
}

/** `scan_status`: `code` is the scanned text. The same status again is a no-op on the server. */
export function changeStatus(
  workspaceId: string,
  body: components['schemas']['ScanStatusBody'],
): Promise<Container> {
  return apiFetch<Container>(`${base(workspaceId)}/scan/status`, { method: 'POST', body });
}

/** `container_status`: the change from the detail of a container, without a scan. */
export function setContainerStatus(
  workspaceId: string,
  id: string,
  body: components['schemas']['ContainerStatusBody'],
): Promise<Container> {
  return apiFetch<Container>(`${base(workspaceId)}/containers/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body,
    idempotencyKey: crypto.randomUUID(),
  });
}

export function createContainers(
  workspaceId: string,
  body: components['schemas']['CreateContainers'],
): Promise<components['schemas']['CreatedContainers']> {
  return apiFetch(`${base(workspaceId)}/containers`, {
    method: 'POST',
    body,
    idempotencyKey: crypto.randomUUID(),
  });
}

/** `container_update`: merge patch with the changed fields of the card. */
export function updateContainer(
  workspaceId: string,
  container: Pick<Container, 'id' | 'version'>,
  changes: Partial<ContainerCard>,
): Promise<Container> {
  return apiFetch(`${base(workspaceId)}/containers/${encodeURIComponent(container.id)}`, {
    method: 'PATCH',
    body: changes,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${container.version}"`,
  });
}

function maintenancePath(workspaceId: string, containerId: string): string {
  return `${base(workspaceId)}/containers/${encodeURIComponent(containerId)}/maintenance`;
}

export function listMaintenance(
  workspaceId: string,
  containerId: string,
  signal?: AbortSignal,
): Promise<KegMaintenance[]> {
  return apiFetch(maintenancePath(workspaceId, containerId), { signal });
}

/** The keg goes into maintenance and takes no fill. */
export function openMaintenance(
  workspaceId: string,
  containerId: string,
  body: components['schemas']['NewKegMaintenance'],
  idempotencyKey: string,
): Promise<KegMaintenance> {
  return apiFetch(maintenancePath(workspaceId, containerId), {
    method: 'POST',
    body,
    idempotencyKey,
  });
}

/** Ends the open maintenance. The keg is dirty after it. */
export function closeMaintenance(
  workspaceId: string,
  containerId: string,
  body: components['schemas']['KegMaintenanceEnd'],
): Promise<KegMaintenance> {
  return apiFetch(`${maintenancePath(workspaceId, containerId)}/close`, { method: 'POST', body });
}

export function retireContainer(
  workspaceId: string,
  containerId: string,
  note: string,
): Promise<Container> {
  return apiFetch(`${base(workspaceId)}/containers/${encodeURIComponent(containerId)}/retire`, {
    method: 'POST',
    body: note ? { note } : {},
  });
}

/** `label_print`: one PDF with a new QR code for each target (1 to 100). */
export function printTargetLabels(
  workspaceId: string,
  targets: components['schemas']['LabelTarget'][],
  paper: PaperSize,
): Promise<Blob> {
  return apiFetchBlob(`${base(workspaceId)}/labels?paper=${paper}`, {
    method: 'POST',
    body: { targets },
  });
}

export function printLabels(
  workspaceId: string,
  containerIds: string[],
  paper: PaperSize,
): Promise<Blob> {
  return printTargetLabels(
    workspaceId,
    containerIds.map((id) => ({ kind: 'container', id })),
    paper,
  );
}
