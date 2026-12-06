import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../../api/client';
import type { InvitationAccepted } from './api';
import { acceptInvitation } from './api';

const mockApiFetch = vi.mocked(apiFetch);

const accepted = {
  workspace_id: 'ws-1',
  invitation_id: 'inv-1',
} as unknown as InvitationAccepted;

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('acceptInvitation', () => {
  it('posts the token to /v1/invitations/accept', async () => {
    mockApiFetch.mockResolvedValue(accepted);

    await acceptInvitation('token-123');

    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith('/v1/invitations/accept', {
      method: 'POST',
      body: { token: 'token-123' },
    });
  });

  it('returns the value that apiFetch resolves with', async () => {
    mockApiFetch.mockResolvedValue(accepted);

    const result = await acceptInvitation('token-123');

    expect(result).toBe(accepted);
  });
});
