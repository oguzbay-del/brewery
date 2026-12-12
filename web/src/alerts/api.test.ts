import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import {
  createAlertRule,
  deleteAlertRule,
  listAlertRules,
  updateAlertRule,
  type NewAlertRule,
} from './api';

afterEach(() => vi.clearAllMocks());

describe('alert rules api', () => {
  it('lists rules with an encoded workspace id', async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    await listAlertRules('ws 1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/alert-rules', {
      signal: undefined,
    });
  });

  it('passes abort signal to list', async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const controller = new AbortController();
    await listAlertRules('ws-1', controller.signal);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/alert-rules', {
      signal: controller.signal,
    });
  });

  it('creates a rule with an idempotency key', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'rule-1' });
    await createAlertRule('ws-1', {
      name: 'Too warm',
      priority: 1,
      condition: {
        schema_version: 1,
        measurement: 'temp_c',
        op: 'gt',
        value: 22,
        cooldown_min: 60,
      },
    });
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/alert-rules',
      expect.objectContaining({ method: 'POST', idempotencyKey: expect.any(String) }),
    );
  });

  it('patches a rule with If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'rule-1' });
    await updateAlertRule('ws-1', 'rule 1', { name: 'New name' }, 4);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/alert-rules/rule%201',
      expect.objectContaining({ method: 'PATCH', ifMatch: '"4"', body: { name: 'New name' } }),
    );
  });

  it('deletes a rule with If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await deleteAlertRule('ws-1', 'rule/1', 3);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/alert-rules/rule%2F1',
      expect.objectContaining({ method: 'DELETE', ifMatch: '"3"' }),
    );
  });

  it('sends only the changed fields in a patch', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'rule-1' });
    await updateAlertRule('ws-1', 'rule-1', { enabled: false }, 7);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/alert-rules/rule-1',
      expect.objectContaining({ method: 'PATCH', ifMatch: '"7"', body: { enabled: false } }),
    );
  });

  it('does not send an idempotency key on update', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'rule-1' });
    await updateAlertRule('ws-1', 'rule-1', { priority: 3 }, 2);
    const options = vi.mocked(apiFetch).mock.calls[0]?.[1] as unknown as Record<string, unknown>;
    expect(options).not.toHaveProperty('idempotencyKey');
  });

  it('uses a new idempotency key for each create request', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'rule-1' });
    const body: NewAlertRule = {
      name: 'Too warm',
      priority: 1,
      condition: {
        schema_version: 1,
        measurement: 'temp_c',
        op: 'gt',
        value: 22,
        cooldown_min: 60,
      },
    };
    await createAlertRule('ws-1', body);
    await createAlertRule('ws-1', body);
    const keys = vi.mocked(apiFetch).mock.calls.map((call) => {
      const options = call[1] as unknown as { idempotencyKey?: string } | undefined;
      return options?.idempotencyKey;
    });
    expect(keys).toHaveLength(2);
    expect(keys[0]).toEqual(expect.any(String));
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('reports a failed update to the caller', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('failed'));
    await expect(updateAlertRule('ws-1', 'r1', { name: 'New' }, 1)).rejects.toThrow('failed');
  });

  it('reports a failed delete to the caller', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('failed'));
    await expect(deleteAlertRule('ws-1', 'r1', 3)).rejects.toThrow('failed');
  });
});
