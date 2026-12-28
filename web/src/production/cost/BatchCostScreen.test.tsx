import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { BatchCostScreen, rangeStart } from './BatchCostScreen';
import { getBatchCosts, type BatchCostItem, type BatchCostSummary } from './api';
import { batchCostText } from './text';

vi.mock('./api');

const read = vi.mocked(getBatchCosts);
const text = batchCostText();

function item(values: Partial<BatchCostItem>): BatchCostItem {
  return {
    batch_id: 'b1',
    code: 'B-1',
    name: '',
    recipe_id: 'r1',
    recipe_name: 'Pale Ale',
    date: '2026-10-01',
    status: 'ok',
    volume_l: 20,
    packaged: true,
    total_cost: '20.00',
    cost_per_l: '1.000',
    baseline_per_l: '1.100',
    deviation_pct: '-9.1',
    outlier: false,
    estimated: false,
    ...values,
  };
}

const report: BatchCostSummary = {
  from: '2025-12-28',
  to: '2026-12-28',
  currency: 'USD',
  total_cost: '50.00',
  volume_l: '40',
  cost_per_l: '1.250',
  threshold_pct: '15',
  recipes: [{ id: 'r1', name: 'Pale Ale' }],
  batches: [
    item({}),
    item({
      batch_id: 'b2',
      code: 'B-2',
      total_cost: '30.00',
      cost_per_l: '1.500',
      deviation_pct: '36.4',
      outlier: true,
    }),
    item({
      batch_id: 'b3',
      code: 'B-3',
      status: 'no_consumption',
      total_cost: null,
      cost_per_l: null,
      deviation_pct: null,
    }),
  ],
  truncated: false,
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('BatchCostScreen', () => {
  it('shows the batches, the outlier and the batch that is not counted', async () => {
    read.mockResolvedValue(report);
    render(<BatchCostScreen workspaceId="w1" allowed />);

    await screen.findByRole('link', { name: 'B-2' });
    expect(screen.getByRole('img', { name: text.chart })).toBeDefined();
    expect(screen.getByText(text.statuses.no_consumption ?? '')).toBeDefined();
    expect(screen.getByRole('region', { name: text.outliers }).textContent).toContain('1');
    expect(screen.getByRole('region', { name: text.excluded }).textContent).toContain('1');
  });

  it('does not read without the permission', () => {
    render(<BatchCostScreen workspaceId="w1" allowed={false} />);
    expect(screen.getByText(text.denied)).toBeDefined();
    expect(read).not.toHaveBeenCalled();
  });

  it('tells a denied answer apart from a failed one', async () => {
    read.mockRejectedValue(new ApiError(403, { code: 'forbidden' } as never));
    render(<BatchCostScreen workspaceId="w1" allowed />);
    await waitFor(() => expect(screen.getByText(text.denied)).toBeDefined());
  });

  it('asks for the range that the person picks', () => {
    const today = new Date('2026-12-28T12:00:00Z');
    expect(rangeStart('year', today)).toBeNull();
    expect(rangeStart('quarter', today)).toBe('2026-09-28');
    expect(rangeStart('all', today)).toBe('2000-01-01');
  });
});
