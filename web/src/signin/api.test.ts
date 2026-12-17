import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import { linkIdentity, listIdentities, startEmailSignIn, verifyEmailSignIn } from './api';

afterEach(() => vi.clearAllMocks());

describe('sign-in API', () => {
  it('starts an email sign-in', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ expires_in: 900 });
    await startEmailSignIn({ email: 'person@example.com', client: 'web' });
    expect(apiFetch).toHaveBeenCalledWith('/v1/auth/email/start', {
      body: { email: 'person@example.com', client: 'web' },
      signal: undefined,
    });
  });

  it('verifies an email token as a web session', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await verifyEmailSignIn({
      token: 'token',
      client: 'web',
      remember: true,
    });
    expect(apiFetch).toHaveBeenCalledWith('/v1/auth/email/verify', {
      body: {
        token: 'token',
        client: 'web',
        remember: true,
      },
      signal: undefined,
    });
  });

  it('lists the sign-in methods', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [] });
    await listIdentities();
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/identities', { signal: undefined });
  });

  it('links a sign-in method', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await linkIdentity({ provider: 'email', token: 'link-token' });
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/identities', {
      body: { provider: 'email', token: 'link-token' },
      signal: undefined,
    });
  });
});
