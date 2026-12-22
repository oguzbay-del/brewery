import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import {
  deletePasskey,
  listIdentities,
  listPasskeys,
  listSessions,
  revokeSession,
  unlinkIdentity,
} from './api';

afterEach(() => vi.clearAllMocks());

describe('security api', () => {
  it('lists sessions', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listSessions();
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/sessions');
  });

  it('revokes a session', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await revokeSession('session/1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/sessions/session%2F1', { method: 'DELETE' });
  });

  it('lists identities', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listIdentities();
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/identities');
  });

  it('unlinks an identity', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await unlinkIdentity('identity/1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/identities/identity%2F1', { method: 'DELETE' });
  });

  it('lists passkeys from the plain array that the server answers', async () => {
    const passkey = { id: 'p1', name: 'Phone', created_at: '2026-12-01T10:00:00Z' };
    vi.mocked(apiFetch).mockResolvedValue([passkey]);
    await expect(listPasskeys()).resolves.toEqual({ items: [passkey], next_cursor: null });
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/passkeys');
  });

  it('deletes a passkey', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await deletePasskey('passkey/1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/passkeys/passkey%2F1', { method: 'DELETE' });
  });
});
