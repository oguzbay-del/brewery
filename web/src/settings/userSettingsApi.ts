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

function workspaceSettingsPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/settings`;
}

async function recordOf(response: Response): Promise<UserSettingsRecord> {
  const body = (await response.json()) as UserSettings;
  return { settings: body.settings, etag: response.headers.get('etag') ?? `"${body.version}"` };
}

async function getSettings(path: string, signal?: AbortSignal): Promise<UserSettingsRecord> {
  return recordOf(await apiFetchResponse(path, { signal }));
}

async function updateSettings(
  path: string,
  patch: SettingsValues,
  etag: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return recordOf(
    await apiFetchResponse(path, {
      method: 'PATCH',
      body: patch,
      contentType: 'application/merge-patch+json',
      ifMatch: etag,
      signal,
    }),
  );
}

/** `user_settings_get`. */
export function getUserSettings(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return getSettings(settingsPath(workspaceId), signal);
}

/** `user_settings_update`: a merge patch. `null` sets a field back to the region default. */
export function updateUserSettings(
  workspaceId: string,
  patch: SettingsValues,
  etag: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return updateSettings(settingsPath(workspaceId), patch, etag, signal);
}

/** `settings_get`: the settings that all members of the workspace share. */
export function getWorkspaceSettings(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return getSettings(workspaceSettingsPath(workspaceId), signal);
}

/** `settings_update`: needs `workspace.manage`. `null` removes the workspace value. */
export function updateWorkspaceSettings(
  workspaceId: string,
  patch: SettingsValues,
  etag: string,
  signal?: AbortSignal,
): Promise<UserSettingsRecord> {
  return updateSettings(workspaceSettingsPath(workspaceId), patch, etag, signal);
}
