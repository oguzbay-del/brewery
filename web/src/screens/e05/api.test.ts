import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { createStockCorrection, type CorrectionBody, type CorrectionResult } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

const mockApiFetch = vi.mocked(apiFetch);

const adjust: CorrectionBody = {
  lot_id: 'lot-1',
  scanned_document_id: 'doc-1',
  movement: { kind: 'adjust', quantity: -2, unit: 'kg' },
  reason: 'Paper record',
};

const count: CorrectionBody = {
  lot_id: 'lot-1',
  movement: { kind: 'count', quantity: 4, unit: 'kg' },
  reason: 'Count on paper',
};

const result: CorrectionResult = {
  movement: {
    id: 'movement-1',
    lot_id: 'lot-1',
    kind: 'adjust',
    quantity: -2,
    occurred_at: '2026-12-06T00:00:00Z',
    created_at: '2026-12-06T00:00:00Z',
    reason: 'Paper record',
  },
  scanned_document_id: 'doc-1',
  negative_stock: null,
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('createStockCorrection', () => {
  it('posts the encoded path, body and stable idempotency key', async () => {
    mockApiFetch.mockResolvedValueOnce(result);

    await expect(createStockCorrection('ws /1', adjust, 'idem-1')).resolves.toBe(result);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%20%2F1/stock/corrections', {
      method: 'POST',
      body: adjust,
      idempotencyKey: 'idem-1',
    });
  });

  it('passes a count without a document unchanged', async () => {
    const counted: CorrectionResult = {
      movement: { ...result.movement, kind: 'count', quantity: -6, counted_quantity: 4 },
      scanned_document_id: null,
      negative_stock: null,
    };
    mockApiFetch.mockResolvedValueOnce(counted);

    await expect(createStockCorrection('ws-1', count, 'idem-2')).resolves.toBe(counted);
    expect(mockApiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/stock/corrections', {
      method: 'POST',
      body: count,
      idempotencyKey: 'idem-2',
    });
  });

  it.each([422, 403])('propagates HTTP %i without retry', async (status) => {
    const error = new ApiError(status, null);
    mockApiFetch.mockRejectedValueOnce(error);

    await expect(createStockCorrection('ws-1', adjust, 'idem-3')).rejects.toBe(error);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });
});
