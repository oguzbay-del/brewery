import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client');

import { apiFetch } from '../../api/client';
import { findStockLots, getLotTrace, listRecallContainers } from './api';

const apiFetchMock = vi.mocked(apiFetch);

describe('e50 api', () => {
  afterEach(() => {
    apiFetchMock.mockReset();
  });

  it('findStockLots requests the stock lots endpoint with q and limit', async () => {
    await findStockLots('ws1', 'malt');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/stock/lots?q=malt&limit=50');
  });

  it('listRecallContainers requests the recall containers endpoint and encodes the lot id', async () => {
    await listRecallContainers('ws1', 'lot 1/2');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws1/recall/lots/lot%201%2F2/containers?limit=200',
    );
  });

  it('getLotTrace requests the lot trace endpoint and encodes the lot id', async () => {
    await getLotTrace('ws1', 'lot 1/2');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/stock/lots/lot%201%2F2/trace');
  });
});
