import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch, newUuid } from '../api/client';
import { listLots } from '../inventory/api';
import { deductStock, findLots, putActual, type StockLot } from './actualsApi';

vi.mock('../api/client', () => ({
  apiFetch: vi.fn(),
  newUuid: vi.fn(() => 'generated-key'),
}));

vi.mock('../inventory/api', () => ({
  listLots: vi.fn(),
}));

function lot(id: string): StockLot {
  return { id } as unknown as StockLot;
}

describe('actualsApi', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(apiFetch).mockResolvedValue({} as never);
    vi.mocked(newUuid).mockReturnValue('generated-key');
  });

  it('encodes the workspace, batch, line kind and line id in the putActual path', async () => {
    await putActual('ws/1', 'batch 2', 'fermentable', 'line/3', 1.25);

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%2F1/batches/batch%202/actuals/fermentable/line%2F3',
      {
        method: 'PUT',
        body: { actual_amount_kg: 1.25 },
      },
    );
  });

  it('sends the notes of putActual when they are present', async () => {
    await putActual('ws', 'batch', 'hop', 'hop-1', 0.5, 'dry hop');

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/batches/batch/actuals/hop/hop-1', {
      method: 'PUT',
      body: { actual_amount_kg: 0.5, notes: 'dry hop' },
    });
  });

  it('omits the notes of putActual when they are null', async () => {
    await putActual('ws', 'batch', 'yeast', 'yeast-1', 0.1, null);

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/batches/batch/actuals/yeast/yeast-1', {
      method: 'PUT',
      body: { actual_amount_kg: 0.1 },
    });
  });

  it('uses the provided idempotency key for the stock deduction', async () => {
    await deductStock('ws', 'batch', 'idem-key');

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/batches/batch/stock-deduction', {
      method: 'POST',
      idempotencyKey: 'idem-key',
    });
  });

  it('uses a new idempotency key for the stock deduction when none is provided', async () => {
    await deductStock('ws', 'batch');

    expect(newUuid).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/batches/batch/stock-deduction', {
      method: 'POST',
      idempotencyKey: 'generated-key',
    });
  });

  it('reads the lot pages until each lot is found', async () => {
    vi.mocked(listLots)
      .mockResolvedValueOnce({ items: [lot('lot-a')], next_cursor: 'page-2' } as never)
      .mockResolvedValueOnce({ items: [lot('lot-c')], next_cursor: null } as never);

    const result = await findLots('ws', ['lot-a', 'lot-c']);

    expect(listLots).toHaveBeenCalledTimes(2);
    expect(listLots).toHaveBeenNthCalledWith(1, 'ws', { limit: 200 });
    expect(listLots).toHaveBeenNthCalledWith(2, 'ws', { limit: 200, cursor: 'page-2' });
    expect(result).toEqual(
      new Map([
        ['lot-a', lot('lot-a')],
        ['lot-c', lot('lot-c')],
      ]),
    );
  });

  it('does not read more pages after each lot is found', async () => {
    vi.mocked(listLots).mockResolvedValueOnce({
      items: [lot('lot-a')],
      next_cursor: 'page-2',
    } as never);

    const result = await findLots('ws', ['lot-a']);

    expect(listLots).toHaveBeenCalledTimes(1);
    expect(result).toEqual(new Map([['lot-a', lot('lot-a')]]));
  });

  it('stops at the last page when a lot is missing', async () => {
    vi.mocked(listLots).mockResolvedValueOnce({
      items: [lot('lot-a')],
      next_cursor: null,
    } as never);

    const result = await findLots('ws', ['lot-a', 'lot-missing']);

    expect(listLots).toHaveBeenCalledTimes(1);
    expect(result).toEqual(new Map([['lot-a', lot('lot-a')]]));
  });

  it('stops when the cursor repeats', async () => {
    vi.mocked(listLots)
      .mockResolvedValueOnce({ items: [], next_cursor: 'same-cursor' } as never)
      .mockResolvedValueOnce({ items: [], next_cursor: 'same-cursor' } as never);

    const result = await findLots('ws', ['lot-missing']);

    expect(listLots).toHaveBeenCalledTimes(2);
    expect(result).toEqual(new Map());
  });
});
