import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import type {
  FermentationProfile,
  FermentationProfileCreate,
  FermentationProfilePatch,
} from './api';
import {
  createFermentationProfile,
  getFermentationProfile,
  updateFermentationProfile,
} from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);

function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    json: async () => body,
  } as unknown as Response;
}

describe('fermentation profile API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubGlobal('crypto', { randomUUID: () => 'request-id-fixed' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('getFermentationProfile calls the profile path with the signal', async () => {
    const profile = { id: 'p1' } as unknown as FermentationProfile;
    apiFetchMock.mockResolvedValueOnce(profile);
    const controller = new AbortController();

    const result = await getFermentationProfile('ws-1', 'p-1', controller.signal);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/fermentation-profiles/p-1', {
      signal: controller.signal,
    });
    expect(result).toBe(profile);
  });

  it('createFermentationProfile POSTs to the collection with the body and idempotency key', async () => {
    const created = { id: 'p1' } as unknown as FermentationProfile;
    apiFetchMock.mockResolvedValueOnce(created);
    const body = { name: 'Ale' } as unknown as FermentationProfileCreate;

    const result = await createFermentationProfile('ws-1', body, 'key-1');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/fermentation-profiles', {
      method: 'POST',
      body,
      idempotencyKey: 'key-1',
    });
    expect(result).toBe(created);
  });

  it('updateFermentationProfile sends a merge-patch with the If-Match header', async () => {
    const updated = { id: 'p1' } as unknown as FermentationProfile;
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(updated));
    vi.stubGlobal('fetch', fetchMock);
    const body = { name: 'Lager' } as unknown as FermentationProfilePatch;

    const result = await updateFermentationProfile('ws-1', 'p-1', body, 3);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/v1/workspaces/ws-1/fermentation-profiles/p-1');
    expect(init.method).toBe('PATCH');
    expect(init.credentials).toBe('include');
    expect(init.body).toBe(JSON.stringify(body));
    expect(init.headers).toMatchObject({
      Accept: 'application/json',
      'Content-Type': 'application/merge-patch+json',
      'If-Match': '"3"',
      'X-Request-ID': 'request-id-fixed',
    });
    expect(result).toEqual(updated);
  });

  it('updateFermentationProfile removes a trailing slash from the base URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com/');
    const updated = { id: 'p1' } as unknown as FermentationProfile;
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(updated));
    vi.stubGlobal('fetch', fetchMock);

    await updateFermentationProfile('ws-1', 'p-1', {} as unknown as FermentationProfilePatch, 1);

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v1/workspaces/ws-1/fermentation-profiles/p-1');
  });
});
