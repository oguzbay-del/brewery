import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import { acceptInvitation } from './api';

afterEach(() => vi.clearAllMocks());

describe('invitation API', () => {
  it('accepts an existing invitation token', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await acceptInvitation('token');
    expect(apiFetch).toHaveBeenCalledWith('/v1/invitations/accept', {
      body: { token: 'token' },
    });
  });
});
