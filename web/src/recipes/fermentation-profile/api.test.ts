import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFermentationProfile,
  listFermentationProfiles,
  updateFermentationProfile,
} from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubResponse(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
}

describe('fermentation profile API', () => {
  it('lists profiles from the encoded workspace', async () => {
    stubResponse({ items: [], next_cursor: null });
    await listFermentationProfiles('ws / 1');
    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%20%2F%201/fermentation-profiles',
      expect.objectContaining({ credentials: 'include', method: 'GET' }),
    );
  });

  it('creates a profile with an idempotency key', async () => {
    stubResponse({ id: 'profile-1' });
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000001');
    await createFermentationProfile(
      'ws-1',
      {
        name: 'Ale',
        steps: [{ name: 'Primary', temp_c: 19, duration_min: 1440 }],
      },
      '00000000-0000-4000-8000-000000000001',
    );
    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/fermentation-profiles',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          name: 'Ale',
          steps: [{ name: 'Primary', temp_c: 19, duration_min: 1440 }],
        }),
      }),
    );
    const headers = new Headers(vi.mocked(fetch).mock.calls[0]?.[1]?.headers);
    expect(headers.get('Idempotency-Key')).toBe('00000000-0000-4000-8000-000000000001');
  });

  it('patches the profile with its version', async () => {
    stubResponse({ id: 'profile-1', version: 3 });
    await updateFermentationProfile('ws-1', 'profile / 1', { name: 'Lager' }, 2);
    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/fermentation-profiles/profile%20%2F%201',
      expect.objectContaining({ method: 'PATCH' }),
    );
    const headers = new Headers(vi.mocked(fetch).mock.calls[0]?.[1]?.headers);
    expect(headers.get('If-Match')).toBe('"2"');
  });
});
