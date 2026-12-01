import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../../api/client';
import { createWaterProfile, listWaterProfiles, updateWaterProfile } from './api';

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('water profile api', () => {
  it('lists profiles in the encoded workspace', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listWaterProfiles('ws 1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/water-profiles', {
      signal: undefined,
    });
  });

  it('creates with an idempotency key', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'p-1', name: 'Tap', kind: 'source', version: 1 });
    await createWaterProfile('ws-1', { name: 'Tap', kind: 'source' }, 'idem-1');
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/water-profiles',
      expect.objectContaining({ method: 'POST', idempotencyKey: expect.any(String) }),
    );
  });

  it('passes a cursor to list requests', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listWaterProfiles('ws-1', undefined, 'page-2');
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/water-profiles?cursor=page-2',
      { signal: undefined },
    );
  });

  it('patches with If-Match', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: 'p-1', name: 'Lake', kind: 'source', version: 2 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    await updateWaterProfile('ws-1', 'p 1', { name: 'Lake' }, 1);
    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/water-profiles/p%201',
      expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        headers: expect.objectContaining({
          'Content-Type': 'application/merge-patch+json',
          'If-Match': '"1"',
        }),
        body: JSON.stringify({ name: 'Lake' }),
      }),
    );
  });
});
