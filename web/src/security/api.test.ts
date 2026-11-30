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

  it('lists passkeys', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listPasskeys();
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/passkeys');
  });

  it('deletes a passkey', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await deletePasskey('passkey/1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/me/passkeys/passkey%2F1', { method: 'DELETE' });
  });
});
