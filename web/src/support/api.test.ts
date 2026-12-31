import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  approveEmergencyAccess,
  createCorrection,
  getWorkspaceContent,
  listCorrections,
  revokeUserSessions,
  rotateDeviceKey,
} from './api';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone: () => jsonResponse(status, body),
    headers: new Headers(),
  } as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function lastCall(): { url: string; init: RequestInit } {
  const call = fetchMock.mock.calls.at(-1);
  if (call === undefined) throw new Error('fetch was not called');
  return { url: String(call[0]), init: call[1] as RequestInit };
}

describe('support api', () => {
  it('sends the deletion request member id and reason', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { id: 'c1', status: 'pending' }));
    await createCorrection('ws-1', {
      kind: 'deletion_request',
      reason: 'customer asked',
      user_id: 'user-1',
    });
    const { url, init } = lastCall();
    expect(url).toBe('/internal/v1/workspaces/ws-1/corrections');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      kind: 'deletion_request',
      user_id: 'user-1',
      reason: 'customer asked',
    });
  });

  it('sends valid_until only when it is known', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { id: 'c2', status: 'pending' }));
    await createCorrection('ws-1', {
      kind: 'entitlement_grant',
      reason: 'goodwill',
      valid_until: '2030-01-01T00:00:00.000Z',
    });
    expect(JSON.parse(String(lastCall().init.body))).toEqual({
      kind: 'entitlement_grant',
      reason: 'goodwill',
      valid_until: '2030-01-01T00:00:00.000Z',
    });
    fetchMock.mockResolvedValue(jsonResponse(202, { id: 'c3', status: 'pending' }));
    await createCorrection('ws-1', { kind: 'subscription_reverify', reason: 'check store' });
    expect(JSON.parse(String(lastCall().init.body))).toEqual({
      kind: 'subscription_reverify',
      reason: 'check store',
    });
  });

  it('puts the reason in the query of a read', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, []));
    await listCorrections('ws-1', 'audit');
    expect(lastCall().url).toBe('/internal/v1/workspaces/ws-1/corrections?reason=audit');
    fetchMock.mockResolvedValue(jsonResponse(200, { items: [] }));
    await getWorkspaceContent('ws-1', 'batches', 'grant open');
    expect(lastCall().url).toBe('/internal/v1/workspaces/ws-1/content/batches?reason=grant+open');
  });

  it('calls the session revoke and device rotate routes', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { revoked: 3 }));
    const revoked = await revokeUserSessions('ws-1', 'user-1', 'lost phone');
    expect(revoked.revoked).toBe(3);
    expect(lastCall().url).toBe('/internal/v1/workspaces/ws-1/users/user-1/sessions/revoke');

    fetchMock.mockResolvedValue(jsonResponse(204, null));
    await rotateDeviceKey('ws-1', 'device-1', 'key leaked');
    expect(lastCall().url).toBe('/internal/v1/workspaces/ws-1/devices/device-1/rotate-key');
    expect(JSON.parse(String(lastCall().init.body))).toEqual({ reason: 'key leaked' });
  });

  it('sends a reason with the second approval when one is known', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { grant_id: 'g1' }));
    const approval = await approveEmergencyAccess('ws-1', 'req-1', 'verified');
    expect(approval.grant_id).toBe('g1');
    expect(lastCall().url).toBe('/internal/v1/workspaces/ws-1/emergency-access/req-1/approve');
    expect(JSON.parse(String(lastCall().init.body))).toEqual({ reason: 'verified' });
  });
});
