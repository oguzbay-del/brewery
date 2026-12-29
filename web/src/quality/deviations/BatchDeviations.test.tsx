import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BatchDeviations, { type BatchDeviationsLabels } from './BatchDeviations';

const api = vi.hoisted(() => ({ listActualAmounts: vi.fn() }));
vi.mock('./api', () => api);

const labels: BatchDeviationsLabels = {
  title: 'Ingredient deviations',
  loading: 'Loading',
  empty: 'No deviations',
  error: 'Load failed',
  denied: 'Access denied',
  retry: 'Retry',
  previous: 'Previous',
  next: 'Next',
  ingredient: 'Ingredient',
  planned: 'Planned',
  actual: 'Actual',
  deviation: 'Difference',
  notes: 'Notes',
  unknown: 'Unknown',
  amountUnit: 'kg',
  unspecifiedAmountUnit: 'units',
  percentUnit: '%',
};

const deviation = {
  id: 'actual-1',
  actual_amount_kg: 4.6,
  planned_amount_kg: 4.5,
  deviation_kg: 0.1,
  deviation_pct: 2.2,
  line_id: 'line-1',
  line_kind: 'fermentable',
  line_name: 'Pale malt',
  notes: 'Recorded',
  substitute_ingredient_id: null,
  updated_at: '2026-11-28T09:00:00Z',
  version: 1,
};

beforeEach(() => api.listActualAmounts.mockReset());
afterEach(cleanup);

describe('BatchDeviations', () => {
  it('shows only server-recorded deviations', async () => {
    api.listActualAmounts.mockResolvedValue({
      items: [deviation, { ...deviation, id: 'exact', deviation_kg: null, deviation_pct: null }],
      next_cursor: null,
    });

    render(<BatchDeviations workspaceId="workspace" batchId="batch" canRead labels={labels} />);

    expect(await screen.findByText('Pale malt')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('0.1 kg / 2.2 %')).toBeInTheDocument();
    expect(screen.queryByText('2026-11-28T09:00:00Z')).not.toBeInTheDocument();
    expect(screen.queryByText('fermentable')).not.toBeInTheDocument();
  });

  it('shows an unplanned ingredient with null calculated deviations', async () => {
    api.listActualAmounts.mockResolvedValue({
      items: [
        {
          ...deviation,
          id: 'unplanned',
          actual_amount_kg: 0.1,
          deviation_kg: null,
          deviation_pct: null,
          line_id: null,
          line_kind: null,
          line_name: null,
          planned_amount_kg: null,
          substitute_ingredient_id: 'ingredient-1',
        },
      ],
      next_cursor: null,
    });

    render(<BatchDeviations workspaceId="workspace" batchId="batch" canRead labels={labels} />);

    expect(await screen.findByText(labels.unknown)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.queryByText(labels.empty)).not.toBeInTheDocument();
  });

  it('uses a neutral unit label for liquid misc amounts', async () => {
    api.listActualAmounts.mockResolvedValue({
      items: [
        {
          ...deviation,
          id: 'liquid-misc',
          actual_amount_kg: 0.6,
          deviation_kg: 0.1,
          line_kind: 'misc',
          line_name: 'Liquid flavor',
          planned_amount_kg: 0.5,
        },
      ],
      next_cursor: null,
    });

    render(<BatchDeviations workspaceId="workspace" batchId="batch" canRead labels={labels} />);

    expect(await screen.findByText('Liquid flavor')).toBeInTheDocument();
    expect(screen.getByText('0.5 units')).toBeInTheDocument();
    expect(screen.getByText('0.6 units')).toBeInTheDocument();
    expect(screen.getByText('0.1 units / 2.2 %')).toBeInTheDocument();
    expect(screen.queryByText(/kg/)).not.toBeInTheDocument();
  });

  it('does not request data when the host denies read access', () => {
    render(
      <BatchDeviations workspaceId="workspace" batchId="batch" canRead={false} labels={labels} />,
    );

    expect(screen.getByText(labels.denied)).toBeInTheDocument();
    expect(api.listActualAmounts).not.toHaveBeenCalled();
  });

  it('retries a failed load with the same batch', async () => {
    api.listActualAmounts
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<BatchDeviations workspaceId="workspace" batchId="batch" canRead labels={labels} />);

    fireEvent.click(await screen.findByRole('button', { name: labels.retry }));
    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
    expect(api.listActualAmounts).toHaveBeenLastCalledWith(
      'workspace',
      'batch',
      null,
      expect.any(AbortSignal),
    );
  });

  it('resets pagination when the batch changes and rejects cursor cycles', async () => {
    api.listActualAmounts
      .mockResolvedValueOnce({ items: [deviation], next_cursor: 'page-2' })
      .mockResolvedValueOnce({ items: [deviation], next_cursor: 'page-2' })
      .mockResolvedValueOnce({ items: [deviation], next_cursor: null });
    const { rerender } = render(
      <BatchDeviations workspaceId="workspace" batchId="batch-1" canRead labels={labels} />,
    );

    fireEvent.click(await screen.findByRole('button', { name: labels.next }));
    expect(await screen.findByRole('button', { name: labels.previous })).toBeEnabled();
    expect(screen.getByRole('button', { name: labels.next })).toBeDisabled();

    rerender(<BatchDeviations workspaceId="workspace" batchId="batch-2" canRead labels={labels} />);

    expect(await screen.findByRole('button', { name: labels.previous })).toBeDisabled();
    expect(api.listActualAmounts).toHaveBeenLastCalledWith(
      'workspace',
      'batch-2',
      null,
      expect.any(AbortSignal),
    );
  });
});
