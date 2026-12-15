import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInvitation, listInvitationScreenData, revokeInvitation } from './invitationsApi';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('0192f1c0-7a3b-7000-8000-000000000001');
});

describe('invitationsApi', () => {
  it('loads roles and pending invitations', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [{ id: 'role-1', name: 'Operator' }] })),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                id: 'invite-1',
                role_id: 'role-1',
                expires_at: '2026-12-08T00:00:00Z',
                created_at: '2026-12-01T00:00:00Z',
              },
            ],
          }),
        ),
      );

    const result = await listInvitationScreenData('workspace 1');
    expect(result.roles[0]?.name).toBe('Operator');
    expect(result.invitations[0]?.id).toBe('invite-1');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/workspace%201/roles');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/v1/workspaces/workspace%201/invitations');
  });

  it('uses the documented create and revoke requests', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'invite-1', email_sent: true })))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await createInvitation(
      'workspace-1',
      { email: 'brewer@example.com', role_id: 'role-1' },
      'idem-1',
    );
    await revokeInvitation('workspace-1', 'invite/1');

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/workspace-1/invitations');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Idempotency-Key')).toBe(
      'idem-1',
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/v1/workspaces/workspace-1/invitations/invite%2F1');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('DELETE');
  });

  it('returns the mail status of a created invitation', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'invite-1', email_sent: false })),
    );

    const created = await createInvitation(
      'workspace-1',
      { email: 'brewer@example.com', role_id: 'role-1' },
      'idem-1',
    );

    expect(created.email_sent).toBe(false);
  });

  it('rejects an invalid invitation list', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [{ id: 'role-1', name: 'Operator' }] })),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ id: 'invite-1' }] })));

    await expect(listInvitationScreenData('workspace-1')).rejects.toThrow(
      'Invalid invitation response',
    );
  });

  it('rejects an invalid role list', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ id: 'role-1' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] })));

    await expect(listInvitationScreenData('workspace-1')).rejects.toThrow('Invalid role response');
  });
});
