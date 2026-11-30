import { apiFetch } from '../api/client';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';

export type ConnectedApp = components['schemas']['ConnectedApp'];
export type ConnectedApps = components['schemas']['ConnectedApps'];

export async function listConnectedApps(signal?: AbortSignal): Promise<ConnectedApps> {
  return apiFetch<ConnectedApps>('/v1/me/connected-apps', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
}

export async function removeConnectedApp(grantId: string, signal?: AbortSignal): Promise<void> {
  await apiFetch<void>(`/v1/me/connected-apps/${encodeURIComponent(grantId)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
    signal,
  });
}
