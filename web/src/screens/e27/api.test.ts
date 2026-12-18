import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('fermentation profile API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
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
    apiFetchMock.mockResolvedValueOnce(updated);
    const body = { name: 'Lager' } as unknown as FermentationProfilePatch;

    const result = await updateFermentationProfile('ws-1', 'p/1', body, 3);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/fermentation-profiles/p%2F1', {
      method: 'PATCH',
      body,
      contentType: 'application/merge-patch+json',
      ifMatch: '"3"',
    });
    expect(result).toBe(updated);
  });
});
