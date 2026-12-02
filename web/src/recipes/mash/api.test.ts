import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { createMashProfile, deleteMashProfile, listMashProfiles, updateMashProfile } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.mocked(apiFetch).mockReset());

describe('mash profile API', () => {
  it('lists profiles with encoded workspace and query values', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listMashProfiles('space one', { cursor: 'next', sort: '-updated_at' });
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/space%20one/mash-profiles?cursor=next&sort=-updated_at',
      expect.objectContaining({ signal: undefined }),
    );
  });

  it('creates a profile idempotently', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await createMashProfile('ws', { name: 'Mash' }, 'mash-create-1');
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws/mash-profiles',
      expect.objectContaining({
        method: 'POST',
        body: { name: 'Mash' },
        idempotencyKey: 'mash-create-1',
      }),
    );
  });

  it('guards profile updates and deletes with the current version', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await updateMashProfile('ws', { id: 'profile/1', version: 4 }, { target_ph: 5.3 });
    await deleteMashProfile('ws', { id: 'profile/1', version: 4 });
    expect(apiFetch).toHaveBeenNthCalledWith(1, '/v1/workspaces/ws/mash-profiles/profile%2F1', {
      method: 'PATCH',
      body: { target_ph: 5.3 },
      ifMatch: '"4"',
    });
    expect(apiFetch).toHaveBeenNthCalledWith(2, '/v1/workspaces/ws/mash-profiles/profile%2F1', {
      method: 'DELETE',
      ifMatch: '"4"',
    });
  });
});
