import { apiFetch } from '../api/client';

const DEVICES_SEGMENT = 'devices';

export type DeviceKind = 'ispindel' | 'rapt';

export interface Device {
  id: string;
  workspaceId: string;
  name: string;
  kind: DeviceKind;
  etag: string | null;
  version: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastSeenAt: string | null;
}

export interface CreateDeviceInput {
  name: string;
  kind: DeviceKind;
}

export interface UpdateDeviceInput {
  name?: string;
  kind?: DeviceKind;
}

export interface DeviceKey {
  key: string;
  deviceId: string | null;
  deviceName: string | null;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface WriteOptions extends RequestOptions {
  idempotencyKey?: string;
  ifMatch?: string;
}

type UnknownRecord = Record<string, unknown>;

export function devicesPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/${DEVICES_SEGMENT}`;
}

export function devicePath(workspaceId: string, deviceId: string): string {
  return `${devicesPath(workspaceId)}/${encodeURIComponent(deviceId)}`;
}

export function createIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const random = Math.random().toString(16).slice(2, 10);
  return `idem-${Date.now().toString(16)}-${random}`;
}

export function ifMatchFor(device: Pick<Device, 'etag' | 'version'>): string | undefined {
  if (device.etag) return device.etag;
  if (device.version !== null && device.version !== undefined) {
    return String(device.version);
  }
  return undefined;
}

export async function listDevices(
  workspaceId: string,
  options: RequestOptions = {},
): Promise<Device[]> {
  const payload = await apiFetch<unknown>(devicesPath(workspaceId), {
    method: 'GET',
    signal: options.signal,
  });
  return extractList(payload, workspaceId);
}

export async function createDevice(
  workspaceId: string,
  input: CreateDeviceInput,
  options: WriteOptions = {},
): Promise<DeviceKey> {
  const payload = await apiFetch<unknown>(devicesPath(workspaceId), {
    method: 'POST',
    headers: writeHeaders(options),
    body: { name: input.name, kind: input.kind },
    signal: options.signal,
  });
  return normalizeDeviceKey(payload, input.name);
}

export async function updateDevice(
  workspaceId: string,
  deviceId: string,
  input: UpdateDeviceInput,
  options: WriteOptions = {},
): Promise<Device> {
  const payload = await apiFetch<unknown>(devicePath(workspaceId, deviceId), {
    method: 'PATCH',
    headers: writeHeaders(options),
    body: { ...input },
    signal: options.signal,
  });
  return normalizeDevice(payload, workspaceId);
}

export async function deleteDevice(
  workspaceId: string,
  deviceId: string,
  options: WriteOptions = {},
): Promise<void> {
  await apiFetch<unknown>(devicePath(workspaceId, deviceId), {
    method: 'DELETE',
    headers: writeHeaders(options),
    signal: options.signal,
  });
}

export async function rotateDeviceKey(
  workspaceId: string,
  deviceId: string,
  options: WriteOptions = {},
): Promise<DeviceKey> {
  const payload = await apiFetch<unknown>(`${devicePath(workspaceId, deviceId)}/rotate-key`, {
    method: 'POST',
    headers: writeHeaders(options),
    signal: options.signal,
  });
  return normalizeDeviceKey(payload, null);
}

function writeHeaders(options: WriteOptions): Record<string, string> {
  const headers: Record<string, string> = {
    'Idempotency-Key': options.idempotencyKey ?? createIdempotencyKey(),
  };
  if (options.ifMatch) {
    headers['If-Match'] = options.ifMatch;
  }
  return headers;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(source: UnknownRecord, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value !== '') return value;
  }
  return null;
}

function readNumber(source: UnknownRecord, keys: readonly string[]): number | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value !== '') {
      const parsed = Number(value);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return null;
}

function unwrap(payload: unknown): unknown {
  if (!isRecord(payload)) return payload;
  for (const key of ['data', 'result', 'item']) {
    const nested = payload[key];
    if (isRecord(nested)) return nested;
  }
  return payload;
}

function normalizeKind(value: string | null): DeviceKind {
  const normalized = (value ?? '').toLowerCase();
  return normalized.includes('rapt') ? 'rapt' : 'ispindel';
}

function normalizeDevice(raw: unknown, workspaceId: string): Device {
  const record = isRecord(unwrap(raw)) ? (unwrap(raw) as UnknownRecord) : {};
  return {
    id: readString(record, ['id', 'device_id', 'deviceId']) ?? '',
    workspaceId: readString(record, ['workspace_id', 'workspaceId']) ?? workspaceId,
    name: readString(record, ['name', 'label']) ?? '',
    kind: normalizeKind(readString(record, ['kind', 'type', 'device_type', 'deviceType'])),
    etag: readString(record, ['etag', 'version_tag', 'versionTag']),
    version: readNumber(record, ['version', 'revision']),
    createdAt: readString(record, ['created_at', 'createdAt']),
    updatedAt: readString(record, ['updated_at', 'updatedAt']),
    lastSeenAt: readString(record, ['last_seen_at', 'lastSeenAt', 'last_seen']),
  };
}

function extractList(payload: unknown, workspaceId: string): Device[] {
  const candidates: unknown[] = [payload];
  const unwrapped = unwrap(payload);
  if (unwrapped !== payload) candidates.push(unwrapped);

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.map((item) => normalizeDevice(item, workspaceId));
    }
    if (isRecord(candidate)) {
      for (const key of ['items', 'devices', 'results', 'data']) {
        const value = candidate[key];
        if (Array.isArray(value)) {
          return value.map((item) => normalizeDevice(item, workspaceId));
        }
      }
    }
  }
  return [];
}

function normalizeDeviceKey(payload: unknown, fallbackName: string | null): DeviceKey {
  const record = isRecord(unwrap(payload)) ? (unwrap(payload) as UnknownRecord) : {};
  const key = readString(record, ['key', 'device_key', 'deviceKey', 'api_key', 'apiKey', 'token']);
  if (!key) {
    throw new Error('Device key missing from response');
  }
  const deviceRecord = isRecord(record.device) ? record.device : record;
  return {
    key,
    deviceId: readString(deviceRecord, ['id', 'device_id', 'deviceId']),
    deviceName: readString(deviceRecord, ['name', 'label']) ?? fallbackName,
  };
}
