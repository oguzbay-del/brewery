import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import { acceptInvitation, setMemberPin } from './api';

afterEach(() => vi.clearAllMocks());

describe('invitation API', () => {
  it('accepts an existing invitation token', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await acceptInvitation('token');
    expect(apiFetch).toHaveBeenCalledWith('/v1/invitations/accept', {
      body: { token: 'token' },
    });
  });

  it('sets the accepted member PIN through the verified workspace contract', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await setMemberPin('workspace/id', { pin: '123456' });
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace%2Fid/me/pin', {
      method: 'PUT',
      body: { pin: '123456' },
    });
  });
});
