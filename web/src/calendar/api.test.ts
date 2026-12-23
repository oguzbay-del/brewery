import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../api/client';
import { createBackwardPlan, listCalendar, listPlanRecipes } from './api';

afterEach(() => vi.clearAllMocks());

describe('calendar api', () => {
  it('lists calendar entries with encoded workspace and date range', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [] });
    await listCalendar('ws 1', '2026-11-01', '2026-12-01');
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/calendar?from=2026-11-01&to=2026-12-01',
      { signal: undefined },
    );
  });

  it('passes the abort signal', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [] });
    const controller = new AbortController();
    await listCalendar('ws-1', '2026-11-01', '2026-12-01', controller.signal);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/calendar?from=2026-11-01&to=2026-12-01',
      { signal: controller.signal },
    );
  });

  it('posts a backward plan', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      brew_date: '2026-10-30',
      conditioning_days: 14,
      fermentation_days: 14,
      ready_date: '2026-11-27',
      stages: [],
    });
    await createBackwardPlan('ws-1', {
      recipe_version_id: 'rv-1',
      ready_date: '2026-11-27',
    });
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/calendar/backward-plan',
      expect.objectContaining({
        method: 'POST',
        body: {
          recipe_version_id: 'rv-1',
          ready_date: '2026-11-27',
        },
      }),
    );
  });

  it('reads every recipe page for the plan', async () => {
    vi.mocked(apiFetch)
      .mockResolvedValueOnce({ items: [{ id: 'a' }], next_cursor: 'c1' })
      .mockResolvedValueOnce({ items: [{ id: 'b' }], next_cursor: null });
    expect(await listPlanRecipes('ws-1')).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual([
      '/v1/workspaces/ws-1/recipes?limit=200&sort=name',
      '/v1/workspaces/ws-1/recipes?limit=200&sort=name&cursor=c1',
    ]);
  });
});
