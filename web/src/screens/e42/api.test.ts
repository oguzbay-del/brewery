import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAuditEntries, toAuditEntry, type AuditEntry } from './api';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../../api/client', () => ({ apiFetch }));

afterEach(() => {
  vi.clearAllMocks();
});

const entry: AuditEntry = {
  id: '0192f1c07a3b7000800000000000000e',
  occurred_at: '2026-12-01T10:00:00Z',
  actor: { id: '0192f1c07a3b7000800000000000000a', display_name: 'Ada' },
  action: 'recipe.approve',
  resource_type: 'recipe',
  resource_id: '0192f1c07a3b7000800000000000000b',
  summary: 'Recipe approved',
  request_id: '0192f1c07a3b7000800000000000000c',
};

describe('getAuditEntries', () => {
  it('reads the audit entries of the workspace', async () => {
    apiFetch.mockResolvedValue({ items: [entry] });

    const result = await getAuditEntries('ws-1');

    expect(result.items).toHaveLength(1);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = apiFetch.mock.calls[0] as [string, { signal?: AbortSignal }];
    expect(path).toBe('/v1/workspaces/ws-1/audit-entries');
    expect(init).toEqual({ signal: undefined });
  });

  it('sends the server filters in the query', async () => {
    apiFetch.mockResolvedValue({ items: [], next_cursor: 'c1' });

    await getAuditEntries('ws-1', { action: 'recipe.approve', limit: 50 });

    const [path] = apiFetch.mock.calls[0] as [string];
    expect(path).toBe('/v1/workspaces/ws-1/audit-entries?action=recipe.approve&limit=50');
  });

  it('reports a failed response', async () => {
    apiFetch.mockRejectedValue(new Error('HTTP 500 (internal)'));

    await expect(getAuditEntries('ws-1')).rejects.toThrow('HTTP 500 (internal)');
  });
});

describe('toAuditEntry', () => {
  it('maps a server entry to a screen row', () => {
    expect(toAuditEntry(entry)).toEqual({
      id: entry.id,
      occurredAt: '2026-12-01T10:00:00Z',
      actor: 'Ada',
      action: 'recipe.approve',
      target: 'recipe',
      outcomeLabel: 'Recipe approved',
      outcomeTone: 'neutral',
    });
  });
});
