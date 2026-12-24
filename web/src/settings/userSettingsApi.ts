import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetchResponse } from '../api/client';

export type UserSettings = components['schemas']['Settings'];
export type SettingsValues = components['schemas']['SettingsValues'];

export interface UserSettingsRecord {
  settings: SettingsValues;
  /** The version of the record, for `If-Match`. */
  etag: string;
}

function settingsPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/me/settings`;
}

async function recordOf(response: Response): Promise<UserSettingsRecord> {
  const body = (await response.json()) as UserSettings;
  return { settings: body.settings, etag: response.headers.get('etag') ?? `"${body.version}"` };
}

/** `user_settings_get`. */
export async function getUserSettings(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return recordOf(await apiFetchResponse(settingsPath(workspaceId), { signal }));
}

/** `user_settings_update`: a merge patch. `null` sets a field back to the region default. */
export async function updateUserSettings(
  workspaceId: string,
  patch: SettingsValues,
  etag: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return recordOf(
    await apiFetchResponse(settingsPath(workspaceId), {
      method: 'PATCH',
      body: patch,
      contentType: 'application/merge-patch+json',
      ifMatch: etag,
      signal,
    }),
  );
}
