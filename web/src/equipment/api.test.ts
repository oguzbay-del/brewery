import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../api/client';
import { createEquipmentWizard, getEquipment, listEquipment } from './api';

afterEach(() => {
  vi.clearAllMocks();
});

describe('equipment api', () => {
  it('lists equipment with an encoded workspace id', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await expect(listEquipment('ws 1')).resolves.toEqual({ items: [], next_cursor: null });
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/equipment', { signal: undefined });
  });

  it('passes the abort signal to the list request', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    const controller = new AbortController();
    await listEquipment('ws-1', controller.signal);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/equipment', {
      signal: controller.signal,
    });
  });

  it('gets one encoded equipment id', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'eq 1' });
    await getEquipment('ws-1', 'eq 1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/equipment/eq%201', {
      signal: undefined,
    });
  });

  it('creates equipment through the wizard with an idempotency key', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'eq-1' });
    await createEquipmentWizard('ws-1', {
      method: 'all_grain',
      batch_volume_l: 20,
      kettle_volume_l: 30,
      name: 'Brew house',
      efficiency_pct: 72,
    });
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/equipment/wizard',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ batch_volume_l: 20, kettle_volume_l: 30 }),
        idempotencyKey: expect.any(String),
      }),
    );
  });
});
