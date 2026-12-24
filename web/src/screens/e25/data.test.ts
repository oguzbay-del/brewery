import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { listBatches } from '../../batches/api';
import { listYeastHarvests } from './api';
import { loadYeastData } from './data';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));
vi.mock('../../batches/api', () => ({ listBatches: vi.fn() }));
vi.mock('./api', () => ({ listYeastHarvests: vi.fn() }));

const mockFetch = vi.mocked(apiFetch);
const mockBatches = vi.mocked(listBatches);
const mockHarvests = vi.mocked(listYeastHarvests);

type HarvestPage = Awaited<ReturnType<typeof listYeastHarvests>>;
type BatchPage = Awaited<ReturnType<typeof listBatches>>;

/** The rows are opaque to `loadYeastData`: it only collects them. */
function pageOf<T>(items: unknown[], nextCursor: string | null = null): T {
  return { items, next_cursor: nextCursor } as unknown as T;
}

describe('loadYeastData', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads all pages of the harvests, the batches and the yeasts', async () => {
    const signal = new AbortController().signal;
    mockHarvests
      .mockResolvedValueOnce(pageOf<HarvestPage>([{ id: 'harvest-1' }], 'harvest-page-2'))
      .mockResolvedValueOnce(pageOf<HarvestPage>([{ id: 'harvest-2' }]));
    mockBatches
      .mockResolvedValueOnce(pageOf<BatchPage>([{ id: 'batch-1' }], 'batch-page-2'))
      .mockResolvedValueOnce(pageOf<BatchPage>([{ id: 'batch-2' }]));
    mockFetch
      .mockResolvedValueOnce(pageOf<unknown>([{ id: 'yeast-1' }], 'p/2+3='))
      .mockResolvedValueOnce(pageOf<unknown>([{ id: 'yeast-2' }]));

    const data = await loadYeastData('ws-1', signal);

    expect(data.harvests).toEqual([{ id: 'harvest-1' }, { id: 'harvest-2' }]);
    expect(data.batches).toEqual([{ id: 'batch-1' }, { id: 'batch-2' }]);
    expect(data.yeasts).toEqual([{ id: 'yeast-1' }, { id: 'yeast-2' }]);

    expect(mockHarvests).toHaveBeenNthCalledWith(1, 'ws-1', {
      cursor: undefined,
      limit: 200,
      signal,
    });
    expect(mockHarvests).toHaveBeenNthCalledWith(2, 'ws-1', {
      cursor: 'harvest-page-2',
      limit: 200,
      signal,
    });
    expect(mockBatches).toHaveBeenNthCalledWith(1, 'ws-1', { cursor: undefined }, signal);
    expect(mockBatches).toHaveBeenNthCalledWith(2, 'ws-1', { cursor: 'batch-page-2' }, signal);

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      '/v1/workspaces/ws-1/ingredients?kind=yeast&limit=200',
      { signal },
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      '/v1/workspaces/ws-1/ingredients?kind=yeast&limit=200&cursor=p%2F2%2B3%3D',
      { signal },
    );

    expect(mockHarvests).toHaveBeenCalledTimes(2);
    expect(mockBatches).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('rejects the whole load when one list fails', async () => {
    const signal = new AbortController().signal;
    mockHarvests.mockResolvedValueOnce(pageOf<HarvestPage>([{ id: 'harvest-1' }]));
    mockBatches.mockRejectedValueOnce(new Error('batches unavailable'));
    mockFetch.mockResolvedValueOnce(pageOf<unknown>([{ id: 'yeast-1' }]));

    await expect(loadYeastData('ws-1', signal)).rejects.toThrow('batches unavailable');
  });
});
