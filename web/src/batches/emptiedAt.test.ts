import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listCipRuns } from '../screens/e22/api';
import { getBatchSummary } from './api';
import { findEmptiedOffer } from './emptiedAt';
import { getTanksNow } from './tankPlacementApi';

vi.mock('../screens/e22/api', () => ({
  listCipRuns: vi.fn(),
}));

vi.mock('./api', () => ({
  getBatchSummary: vi.fn(),
}));

vi.mock('./tankPlacementApi', () => ({
  getTanksNow: vi.fn(),
}));

type CleaningRun = { result: string; started_at: string };
type TankRow = { batch_id: string; vessel_id: string };

function summaryWithPackaging(occurredAt: string) {
  return {
    stage_events: [{ to_stage: 'packaging', occurred_at: occurredAt }],
  } as never;
}

function tour(rows: TankRow[]) {
  return { items: rows } as never;
}

function runs(items: CleaningRun[]) {
  return { items } as never;
}

describe('findEmptiedOffer', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns null without a packaging event and does not request tanks', async () => {
    vi.mocked(getBatchSummary).mockResolvedValue({
      stage_events: [{ to_stage: 'fermentation', occurred_at: '2026-01-01T09:00:00Z' }],
    } as never);

    const offer = await findEmptiedOffer('ws', 'batch-1');

    expect(offer).toBeNull();
    expect(getTanksNow).not.toHaveBeenCalled();
    expect(listCipRuns).not.toHaveBeenCalled();
  });

  it('returns the newest passed cleaning after packaging', async () => {
    vi.mocked(getBatchSummary).mockResolvedValue(summaryWithPackaging('2026-01-01T10:00:00Z'));
    vi.mocked(getTanksNow).mockResolvedValue(tour([{ batch_id: 'batch-1', vessel_id: 'tank-1' }]));
    vi.mocked(listCipRuns).mockResolvedValue(
      runs([
        { result: 'pass', started_at: '2026-01-01T09:00:00Z' },
        { result: 'pass', started_at: '2026-01-01T13:00:00Z' },
        { result: 'pass', started_at: '2026-01-01T11:00:00Z' },
        { result: 'fail', started_at: '2026-01-01T14:00:00Z' },
      ]),
    );

    const offer = await findEmptiedOffer('ws', 'batch-1');

    expect(offer).toBe('2026-01-01T13:00:00Z');
    expect(listCipRuns).toHaveBeenCalledWith('ws', {
      target_id: 'tank-1',
      from: '2026-01-01T10:00:00Z',
    });
  });

  it('ignores a failed cleaning and a cleaning older than packaging', async () => {
    vi.mocked(getBatchSummary).mockResolvedValue(summaryWithPackaging('2026-01-01T10:00:00Z'));
    vi.mocked(getTanksNow).mockResolvedValue(tour([{ batch_id: 'batch-1', vessel_id: 'tank-1' }]));
    vi.mocked(listCipRuns).mockResolvedValue(
      runs([
        { result: 'pass', started_at: '2026-01-01T09:00:00Z' },
        { result: 'fail', started_at: '2026-01-01T11:00:00Z' },
      ]),
    );

    const offer = await findEmptiedOffer('ws', 'batch-1');

    expect(offer).toBeNull();
  });

  it('returns the earliest cleaning when the batch has two tanks', async () => {
    vi.mocked(getBatchSummary).mockResolvedValue(summaryWithPackaging('2026-01-01T10:00:00Z'));
    vi.mocked(getTanksNow).mockResolvedValue(
      tour([
        { batch_id: 'batch-1', vessel_id: 'tank-1' },
        { batch_id: 'batch-1', vessel_id: 'tank-2' },
      ]),
    );
    const byTank: Record<string, CleaningRun[]> = {
      'tank-1': [{ result: 'pass', started_at: '2026-01-01T13:00:00Z' }],
      'tank-2': [{ result: 'pass', started_at: '2026-01-01T11:00:00Z' }],
    };
    vi.mocked(listCipRuns).mockImplementation(async (_workspaceId, params) => {
      const target = String(params?.target_id);
      return runs(byTank[target] ?? []);
    });

    const offer = await findEmptiedOffer('ws', 'batch-1');

    expect(offer).toBe('2026-01-01T11:00:00Z');
    expect(listCipRuns).toHaveBeenCalledTimes(2);
  });

  it('ignores a tank that belongs to another batch', async () => {
    vi.mocked(getBatchSummary).mockResolvedValue(summaryWithPackaging('2026-01-01T10:00:00Z'));
    vi.mocked(getTanksNow).mockResolvedValue(
      tour([
        { batch_id: 'batch-1', vessel_id: 'tank-1' },
        { batch_id: 'batch-2', vessel_id: 'tank-2' },
      ]),
    );
    vi.mocked(listCipRuns).mockImplementation(async (_workspaceId, params) => {
      const target = String(params?.target_id);
      if (target === 'tank-1') {
        return runs([{ result: 'pass', started_at: '2026-01-01T12:00:00Z' }]);
      }
      return runs([{ result: 'pass', started_at: '2026-01-01T11:00:00Z' }]);
    });

    const offer = await findEmptiedOffer('ws', 'batch-1');

    expect(offer).toBe('2026-01-01T12:00:00Z');
    expect(listCipRuns).toHaveBeenCalledTimes(1);
    expect(listCipRuns).toHaveBeenCalledWith('ws', {
      target_id: 'tank-1',
      from: '2026-01-01T10:00:00Z',
    });
  });
});
