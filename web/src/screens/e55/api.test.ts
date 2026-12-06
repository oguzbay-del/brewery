import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../../api/client';
import { getProductionToday, type Today } from './api';

const apiFetchMock = vi.mocked(apiFetch);

function emptyToday(date: string): Today {
  return { date, items: [] } as unknown as Today;
}

describe('getProductionToday', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
  });

  it('calls the production today endpoint with an encoded workspace id and the date', async () => {
    const today = emptyToday('2026-12-06');
    apiFetchMock.mockResolvedValue(today);

    await getProductionToday('ws/1', '2026-12-06');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws%2F1/production/today?date=2026-12-06',
      { signal: undefined },
    );
  });

  it('does not encode an id that needs no encoding', async () => {
    apiFetchMock.mockResolvedValue(emptyToday('2026-01-01'));

    await getProductionToday('workspace-1', '2026-01-01');

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/production/today?date=2026-01-01',
      { signal: undefined },
    );
  });

  it('passes the abort signal', async () => {
    apiFetchMock.mockResolvedValue(emptyToday('2026-12-06'));
    const controller = new AbortController();

    await getProductionToday('workspace-1', '2026-12-06', controller.signal);

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/production/today?date=2026-12-06',
      { signal: controller.signal },
    );
  });

  it('returns the apiFetch result', async () => {
    const today = emptyToday('2026-12-06');
    apiFetchMock.mockResolvedValue(today);

    await expect(getProductionToday('workspace-1', '2026-12-06')).resolves.toBe(today);
  });
});
