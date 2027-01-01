import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => ({ apiFetch: client.apiFetch }));

import { correctStock, countStock, listStockLots, receiveStock, type StockLot } from './api';
import { apiFetch } from '../../api/client';

const lot: StockLot = {
  id: 'lot-1',
  ingredient_id: 'ingredient-1',
  ingredient_name: 'Malt',
  ingredient_kind: 'fermentable',
  lot_code: 'M-1',
  unit: 'kg',
  quantity: 2,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  version: 1,
  cost_currency: null,
  expires_on: null,
  notes: null,
  received_on: null,
  supplier: null,
  unit_cost: null,
};

beforeEach(() => client.apiFetch.mockReset());

describe('stock receiving API', () => {
  it('loads all stock-lot pages', async () => {
    client.apiFetch
      .mockResolvedValueOnce({ items: [lot], next_cursor: 'cursor+1' })
      .mockResolvedValueOnce({ items: [], next_cursor: null });

    await expect(listStockLots('workspace/id')).resolves.toEqual([lot]);

    expect(apiFetch).toHaveBeenNthCalledWith(
      1,
      '/v1/workspaces/workspace%2Fid/stock/lots?limit=100',
      { signal: undefined },
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      '/v1/workspaces/workspace%2Fid/stock/lots?limit=100&cursor=cursor%2B1',
      { signal: undefined },
    );
  });

  it('rejects invalid pages and repeated cursors', async () => {
    client.apiFetch.mockResolvedValueOnce({ items: [{}], next_cursor: null });
    await expect(listStockLots('workspace')).rejects.toThrow('Invalid stock lot response');

    client.apiFetch
      .mockResolvedValueOnce({ items: [], next_cursor: 'same' })
      .mockResolvedValueOnce({ items: [], next_cursor: 'same' });
    await expect(listStockLots('workspace')).rejects.toThrow('Invalid stock lot cursor');
  });

  it('posts the receipt body with its intent key', async () => {
    const body = { ingredient_id: 'ingredient-1', quantity: 4, unit: 'kg' };
    client.apiFetch.mockResolvedValueOnce({ lot, movement: {}, warnings: [] });

    await receiveStock('workspace', body, 'intent-1');

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace/stock/receipts', {
      method: 'POST',
      body,
      idempotencyKey: 'intent-1',
    });
  });

  it('posts only the server-count input with its intent key', async () => {
    client.apiFetch.mockResolvedValueOnce({ lot, movement: {}, warnings: [] });

    await countStock('workspace', 'lot/1', 1.75, 'intent-2');

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace/stock/lots/lot%2F1/movements', {
      method: 'POST',
      body: { kind: 'count', counted_quantity: 1.75 },
      idempotencyKey: 'intent-2',
    });
  });

  it('posts a correction with its key and makes a warning list', async () => {
    const negative = {
      kind: 'negative_stock',
      ingredient_id: 'i',
      ingredient_name: 'M',
      quantity: -1,
    };
    client.apiFetch.mockResolvedValue({ movement: { id: 'm' }, negative_stock: negative });
    const body = {
      lot_id: 'lot-1',
      movement: { kind: 'adjust', quantity: -3, unit: 'kg' },
      reason: 'Loss',
    };
    expect(await correctStock('w 1', body, 'key-1')).toEqual({
      movement: { id: 'm' },
      warnings: [negative],
    });
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/w%201/stock/corrections', {
      method: 'POST',
      body,
      idempotencyKey: 'key-1',
    });
  });
});
