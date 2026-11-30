import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import { createAlertRule, deleteAlertRule, listAlertRules, updateAlertRule } from './api';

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
});
