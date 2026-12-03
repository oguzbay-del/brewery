import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listSharedDeviceMembers, switchSharedDeviceMember } from './sharedDeviceApi';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('0192f1c0-7a3b-7000-8000-000000000001');
});

describe('sharedDeviceApi', () => {
  it('sends the host device key when it lists members', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify([{ member_id: 'member-1', display_name: 'Sam Brewer' }])),
    );
    await expect(listSharedDeviceMembers('device/id', 'device-key')).resolves.toHaveLength(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/shared-devices/device%2Fid/members');
    expect(new Headers(init?.headers).get('X-Device-Key')).toBe('device-key');
  });

  it('posts the selected member and six-digit PIN for a switch', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ member: { member_id: 'member-1', display_name: 'Sam' } })),
    );
    await switchSharedDeviceMember('device-1', 'device-key', 'member-1', '123456');
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ member_id: 'member-1', pin: '123456' });
  });

  it('rejects an invalid member list instead of exposing partial records', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify([{ member_id: 'member-1', display_name: 42 }])),
    );
    await expect(listSharedDeviceMembers('device-1', 'device-key')).rejects.toThrow(
      'Invalid shared device member',
    );
  });
});
