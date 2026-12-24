import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createIngredient,
  createPackageType,
  getNotificationPreferences,
  listAlertRules,
  listBatches,
  listEquipment,
  listIngredients,
  listMembers,
  listPackageTypes,
  listRoles,
  listShifts,
  proposeCalibration,
  putEscalation,
  putNotificationPreferences,
  putShifts,
  updateEquipmentEfficiency,
  type Equipment,
} from './api';
import { setCsrfToken } from '../../api/client';

afterEach(() => vi.unstubAllGlobals());

function json(body: unknown = { items: [], next_cursor: null }) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

describe('WEB-06 API adapters', () => {
  it('sends documented list filters and encoded cursors', async () => {
    const fetchMock = vi.fn().mockImplementation(() => json());
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await listIngredients('ws/1', 'ingredient/next', controller.signal);
    await listEquipment('ws/1', 'equipment/next', controller.signal);
    await listBatches('ws/1', 'batch/next', controller.signal);

    const urls = fetchMock.mock.calls.map((call) => new URL(String(call[0]), 'http://localhost'));
    expect(urls[0]?.pathname).toBe('/v1/workspaces/ws%2F1/ingredients');
    expect(urls[0]?.searchParams.get('source')).toBe('user');
    expect(urls[0]?.searchParams.get('cursor')).toBe('ingredient/next');
    expect(urls[1]?.pathname).toBe('/v1/workspaces/ws%2F1/equipment');
    expect(urls[1]?.searchParams.get('cursor')).toBe('equipment/next');
    expect(urls[2]?.pathname).toBe('/v1/workspaces/ws%2F1/batches');
    expect(urls[2]?.searchParams.get('cursor')).toBe('batch/next');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ signal: controller.signal });
  });

  it('uses idempotency only for documented create operations', async () => {
    const fetchMock = vi.fn().mockImplementation(() => json({ id: 'created' }));
    vi.stubGlobal('fetch', fetchMock);

    await createIngredient('ws', { name: 'Malt', kind: 'fermentable' }, 'ingredient-key');
    await proposeCalibration('ws', 'equipment/1', {
      observations: [{ wort_volume_l: 20, wort_extract_p: 10, malt_kg: 4 }],
    });
    await createPackageType(
      'ws',
      { name: 'Bottle 500 mL', kind: 'bottle', volume_l: 0.5 },
      'package-key',
    );

    const ingredientHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    const calibrationHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    const packageHeaders = new Headers(fetchMock.mock.calls[2]?.[1]?.headers);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/ingredients');
    expect(ingredientHeaders.get('Idempotency-Key')).toBe('ingredient-key');
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      '/v1/workspaces/ws/equipment/equipment%2F1/calibration-proposal',
    );
    expect(calibrationHeaders.has('Idempotency-Key')).toBe(false);
    expect(packageHeaders.get('Idempotency-Key')).toBe('package-key');
  });

  it('sends the equipment version and decoded fields on apply', async () => {
    const fetchMock = vi.fn().mockImplementation(() => json({ id: 'equipment-1' }));
    vi.stubGlobal('fetch', fetchMock);
    const equipment = {
      id: 'equipment-1',
      version: 7,
    } as Equipment;

    await updateEquipmentEfficiency('ws', equipment, 75);

    const request = fetchMock.mock.calls[0]?.[1];
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/equipment/equipment-1');
    expect(request?.method).toBe('PATCH');
    expect(new Headers(request?.headers).get('If-Match')).toBe('"7"');
    expect(JSON.parse(String(request?.body))).toEqual({ efficiency_pct: 75 });
  });

  it('puts preferences with the documented clear-quiet body', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      json({
        timezone: 'UTC',
        push_enabled: true,
        email_enabled: false,
        daily_summary: true,
        summary_time: '17:30',
        quiet_start: null,
        quiet_end: null,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await putNotificationPreferences('ws', { clear_quiet_hours: true, timezone: 'UTC' });

    const request = fetchMock.mock.calls[0]?.[1];
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/me/notification-preferences');
    expect(request?.method).toBe('PUT');
    expect(new Headers(request?.headers).has('Idempotency-Key')).toBe(false);
    expect(JSON.parse(String(request?.body))).toEqual({
      clear_quiet_hours: true,
      timezone: 'UTC',
    });
  });

  it('reads the shift version and sends it with the full list', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response('[]', {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"7"' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    setCsrfToken('token');

    expect(await listShifts('ws')).toEqual({ shifts: [], etag: '"7"' });
    await putShifts('ws', [], '"7"', 'key-1');

    expect(fetchMock.mock.calls[1]?.[0]).toBe('/v1/workspaces/ws/notification-shifts');
    const request = fetchMock.mock.calls[1]?.[1];
    expect(request?.method).toBe('PUT');
    const headers = new Headers(request?.headers);
    expect(headers.get('If-Match')).toBe('"7"');
    expect(headers.get('Idempotency-Key')).toBe('key-1');
    expect(JSON.parse(String(request?.body))).toEqual({ shifts: [] });
    setCsrfToken(null);
  });

  it('patches only the escalation chain of a rule', async () => {
    const fetchMock = vi.fn().mockImplementation(() => json({}));
    vi.stubGlobal('fetch', fetchMock);
    setCsrfToken('token');

    await putEscalation('ws', { id: 'rule/1', version: 4 }, []);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/alert-rules/rule%2F1');
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.method).toBe('PATCH');
    expect(new Headers(request?.headers).get('If-Match')).toBe('"4"');
    expect(JSON.parse(String(request?.body))).toEqual({ escalation: [] });
    setCsrfToken(null);
  });
});
describe('WEB-06 read requests', () => {
  it('getNotificationPreferences sends GET with signal to the correct path', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      json({
        timezone: 'UTC',
        push_enabled: true,
        email_enabled: false,
        daily_summary: true,
        summary_time: '17:30',
        quiet_start: null,
        quiet_end: null,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await getNotificationPreferences('ws', controller.signal);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/me/notification-preferences');
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.method).toBeUndefined();
    expect(request?.body).toBeUndefined();
    expect(request?.signal).toBe(controller.signal);
  });

  it('getNotificationPreferences rejects on server error', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('500 Internal Server Error'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getNotificationPreferences('ws')).rejects.toThrow('500 Internal Server Error');
  });

  it('listPackageTypes sends GET with signal to the correct path', async () => {
    const fetchMock = vi.fn().mockImplementation(() => json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await listPackageTypes('ws', controller.signal);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/package-types');
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.method).toBeUndefined();
    expect(request?.body).toBeUndefined();
    expect(request?.signal).toBe(controller.signal);
  });

  it('listPackageTypes rejects on server error', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('403 Forbidden'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listPackageTypes('ws')).rejects.toThrow('403 Forbidden');
  });

  it('listAlertRules sends GET with signal to the correct path', async () => {
    const fetchMock = vi.fn().mockImplementation(() => json([]));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await listAlertRules('ws', controller.signal);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/alert-rules');
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.method).toBeUndefined();
    expect(request?.body).toBeUndefined();
    expect(request?.signal).toBe(controller.signal);
  });

  it('listAlertRules rejects on server error', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('500 Internal Server Error'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listAlertRules('ws')).rejects.toThrow('500 Internal Server Error');
  });

  it('listMembers sends GET with signal and unwraps items to the correct path', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => json({ items: [{ id: 'm/1', email: 'a@b.co', role: 'admin' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const result = await listMembers('ws', controller.signal);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/members');
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.method).toBeUndefined();
    expect(request?.body).toBeUndefined();
    expect(request?.signal).toBe(controller.signal);
    expect(result).toEqual([{ id: 'm/1', email: 'a@b.co', role: 'admin' }]);
  });

  it('listMembers rejects on server error', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('403 Forbidden'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listMembers('ws')).rejects.toThrow('403 Forbidden');
  });

  it('listRoles sends GET with signal and unwraps items to the correct path', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => json({ items: [{ id: 'r/1', name: 'brewer' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const result = await listRoles('ws', controller.signal);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/ws/roles');
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.method).toBeUndefined();
    expect(request?.body).toBeUndefined();
    expect(request?.signal).toBe(controller.signal);
    expect(result).toEqual([{ id: 'r/1', name: 'brewer' }]);
  });

  it('listRoles rejects on server error', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('500 Internal Server Error'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listRoles('ws')).rejects.toThrow('500 Internal Server Error');
  });
});
