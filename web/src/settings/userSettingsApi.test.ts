import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchResponse } from '../api/client';
import { ApiError } from '../api/errors';
import { getUserSettings, updateUserSettings, type SettingsValues } from './userSettingsApi';

vi.mock('../api/client', () => ({ apiFetchResponse: vi.fn() }));

const mockFetch = vi.mocked(apiFetchResponse);

function settingsOf(value: Record<string, unknown> = {}): SettingsValues {
  return value as unknown as SettingsValues;
}

/** The API answer of `user_settings_get` and `user_settings_update`. */
function fakeResponse(body: unknown, etag: string | null = null): Response {
  return {
    json: async () => body,
    headers: { get: (name: string) => (name === 'etag' ? etag : null) },
  } as unknown as Response;
}

describe('user settings api', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('reads the settings and takes the ETag from the answer header', async () => {
    const settings = settingsOf({ temperature_unit: 'c' });
    const signal = new AbortController().signal;
    mockFetch.mockResolvedValueOnce(fakeResponse({ settings, version: 4 }, '"etag-4"'));

    await expect(getUserSettings('ws 1', signal)).resolves.toEqual({
      settings,
      etag: '"etag-4"',
    });

    expect(mockFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/me/settings', { signal });
  });

  it('builds the ETag from the version when the header is missing', async () => {
    const settings = settingsOf({ temperature_unit: 'c' });
    mockFetch.mockResolvedValueOnce(fakeResponse({ settings, version: 7 }));

    await expect(getUserSettings('ws-1')).resolves.toEqual({
      settings,
      etag: '"7"',
    });
  });

  it('patches the settings with a merge patch and the given tag', async () => {
    const patch = settingsOf({ temperature_unit: 'f' });
    const updated = settingsOf({ temperature_unit: 'f' });
    const signal = new AbortController().signal;
    mockFetch.mockResolvedValueOnce(fakeResponse({ settings: updated, version: 8 }, '"etag-8"'));

    await expect(updateUserSettings('ws-1', patch, '"etag-7"', signal)).resolves.toEqual({
      settings: updated,
      etag: '"etag-8"',
    });

    expect(mockFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/me/settings', {
      method: 'PATCH',
      body: patch,
      contentType: 'application/merge-patch+json',
      ifMatch: '"etag-7"',
      signal,
    });
  });

  it('passes a refused answer to the caller', async () => {
    const error = new ApiError(412, null, 'req-1');
    mockFetch.mockRejectedValueOnce(error);

    await expect(updateUserSettings('ws-1', settingsOf(), '"etag-1"')).rejects.toBe(error);
  });
});
