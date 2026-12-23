import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type DashboardView = components['schemas']['DashboardView'];
export type DashboardCard = components['schemas']['DashboardCard'];
export type CardType = components['schemas']['CardType'];
export type ViewPage = components['schemas']['ViewPage'];
type NewDashboardView = components['schemas']['NewDashboardView'];
type DashboardViewPatch = components['schemas']['DashboardViewPatch'];

const path = (workspaceId: string) =>
  `/v1/workspaces/${encodeURIComponent(workspaceId)}/dashboard-views`;

const viewPath = (workspaceId: string, view: DashboardView) =>
  `${path(workspaceId)}/${encodeURIComponent(view.id)}`;

/** The list sends no `ETag` for each view. The server builds the tag from `version`. */
const tag = (view: DashboardView) => `"${view.version}"`;

export async function listViews(workspaceId: string, signal?: AbortSignal) {
  const list = await apiFetch<components['schemas']['DashboardViewList']>(path(workspaceId), {
    signal,
  });
  return list.views;
}

export function createView(workspaceId: string, body: NewDashboardView, idempotencyKey: string) {
  return apiFetch<DashboardView>(path(workspaceId), { method: 'POST', body, idempotencyKey });
}

export function updateView(workspaceId: string, view: DashboardView, body: DashboardViewPatch) {
  return apiFetch<DashboardView>(viewPath(workspaceId, view), {
    method: 'PATCH',
    contentType: 'application/merge-patch+json',
    ifMatch: tag(view),
    body,
  });
}

export function deleteView(workspaceId: string, view: DashboardView) {
  return apiFetch<void>(viewPath(workspaceId, view), { method: 'DELETE', ifMatch: tag(view) });
}
