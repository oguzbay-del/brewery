import { apiFetch } from '../../api/client';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';

export type Notification = components['schemas']['Notification'];
export type NotificationAction = 'approve' | 'postpone' | 'ignore';
type NotificationPage = components['schemas']['Page_Notification'];

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/notifications`;
}

export const INBOX_STATUSES = 'open,snoozed';
export const HISTORY_STATUSES = 'acknowledged,dismissed,resolved';

export function listNotifications(
  workspaceId: string,
  status: string,
  cursor?: string | null,
  signal?: AbortSignal,
): Promise<NotificationPage> {
  const query = new URLSearchParams({ limit: '200', status });
  if (cursor) query.set('cursor', cursor);
  return apiFetch(`${base(workspaceId)}?${query.toString()}`, { signal });
}

export function actionNotification(
  workspaceId: string,
  notificationId: string,
  action: NotificationAction,
  until?: string,
): Promise<Notification> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(notificationId)}/actions`, {
    method: 'POST',
    body: { action, ...(until ? { until } : {}) },
  });
}
