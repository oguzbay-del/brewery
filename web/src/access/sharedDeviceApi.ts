import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type MemberTile = components['schemas']['MemberTile'];
export type SwitchResponse = components['schemas']['SwitchResponse'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMemberTiles(value: unknown): MemberTile[] {
  if (!Array.isArray(value)) throw new TypeError('Invalid shared device member response');
  return value.map((item, index) => {
    if (
      !isRecord(item) ||
      typeof item.member_id !== 'string' ||
      typeof item.display_name !== 'string'
    ) {
      throw new TypeError(`Invalid shared device member at index ${index}`);
    }
    return { member_id: item.member_id, display_name: item.display_name };
  });
}

export async function listSharedDeviceMembers(
  deviceId: string,
  deviceKey: string,
  signal?: AbortSignal,
): Promise<MemberTile[]> {
  const value = await apiFetch<unknown>(
    `/v1/shared-devices/${encodeURIComponent(deviceId)}/members`,
    {
      headers: { 'X-Device-Key': deviceKey },
      signal,
    },
  );
  return parseMemberTiles(value);
}

export function switchSharedDeviceMember(
  deviceId: string,
  deviceKey: string,
  memberId: string,
  pin: string,
  signal?: AbortSignal,
): Promise<SwitchResponse> {
  return apiFetch<SwitchResponse>(`/v1/shared-devices/${encodeURIComponent(deviceId)}/switch`, {
    method: 'POST',
    headers: { 'X-Device-Key': deviceKey },
    body: { member_id: memberId, pin },
    signal,
  });
}
