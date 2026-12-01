import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryReadView, type InventoryLabels } from './InventoryReadView';
import * as api from './api';

vi.mock('./api');

const labels: InventoryLabels = {
  inventory: 'Inventory',
  lots: 'Lots',
  ingredients: 'Ingredients',
  ingredientDetail: 'Ingredient detail',
  loading: 'Loading',
  empty: 'Empty',
  error: 'Error',
  unavailable: 'Unavailable',
  negativeStock: 'Negative stock',
  search: 'Search',
  ingredientId: 'Ingredient ID',
  negativeOnly: 'Negative only',
  kind: 'Kind',
  source: 'Source',
  updatedSince: 'Updated since',
  invalidDate: 'Invalid date',
  includeDeleted: 'Include deleted',
  sort: 'Sort',
  ascending: 'Ascending',
  descending: 'Descending',
  limit: 'Limit',
  apply: 'Apply',
  next: 'Next',
  previous: 'Previous',
  name: 'Name',
  quantity: 'Quantity',
  unit: 'Unit',
  lotCode: 'Lot code',
  manufacturer: 'Manufacturer',
  origin: 'Origin',
  notes: 'Notes',
  selectIngredient: 'Select ingredient',
  yes: 'Yes',
  no: 'No',
  detailFields: { alpha_pct: 'Alpha acid' },
};

const ingredient: api.Ingredient = {
  id: 'ingredient-1',
  name: 'Cascade',
  kind: 'hop',
  source: 'library',
  detail: { alpha_pct: 5.5 } as unknown as api.Ingredient['detail'],
  origin: 'US',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  version: 1,
  price: '12',
};
const totals: api.Totals = {
  items: [
    {
      ingredient_id: 'ingredient-1',
      ingredient_name: 'Cascade',
      ingredient_kind: 'hop',
      quantity: -2,
      cached_quantity: -2,
      lots: 1,
      unit: 'kg',
    },
  ],
  warnings: [
    {
      kind: 'negative_stock',
      ingredient_id: 'ingredient-1',
      ingredient_name: 'Cascade',
      quantity: -2,
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getTotals).mockResolvedValue(totals);
  vi.mocked(api.listLots).mockResolvedValue({
    items: [
      {
        id: 'lot-1',
        ingredient_id: 'ingredient-1',
        ingredient_name: 'Cascade',
        ingredient_kind: 'hop',
        lot_code: 'L1',
        unit: 'kg',
        quantity: -2,
        unit_cost: 99,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
        version: 1,
      },
    ],
    next_cursor: 'next/lot',
  });
  vi.mocked(api.listIngredients).mockResolvedValue({ items: [ingredient], next_cursor: null });
  vi.mocked(api.getIngredient).mockResolvedValue(ingredient);
});

describe('InventoryReadView', () => {
  it('shows server quantities, units and warnings without prices, and loads details', async () => {
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    expect(await screen.findByText('Negative stock')).toBeInTheDocument();
    expect(screen.getByText('Cascade: -2 kg')).toBeInTheDocument();
    expect(await screen.findByText('Cascade — L1: -2 kg')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Select ingredient: Cascade' }));
    expect(await screen.findByText('US')).toBeInTheDocument();
    expect(screen.getByText('5.5')).toBeInTheDocument();
    expect(screen.queryByText('99')).not.toBeInTheDocument();
    expect(screen.queryByText('12')).not.toBeInTheDocument();
  });

  it('submits filters and follows the lot cursor', async () => {
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const lots = screen.getByRole('region', { name: 'Lots' });
    await within(lots).findByText('Cascade — L1: -2 kg');
    fireEvent.change(within(lots).getByLabelText('Search'), { target: { value: 'Cascade' } });
    fireEvent.change(within(lots).getByLabelText('Ingredient ID'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.click(within(lots).getByLabelText('Negative only'));
    fireEvent.change(within(lots).getByLabelText('Sort'), { target: { value: '-id' } });
    fireEvent.change(within(lots).getByLabelText('Limit'), { target: { value: '25' } });
    fireEvent.click(within(lots).getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(api.listLots).toHaveBeenLastCalledWith(
        'workspace-a',
        {
          q: 'Cascade',
          ingredient_id: 'ingredient-1',
          negative: true,
          sort: '-id',
          limit: 25,
        },
        expect.any(AbortSignal),
      ),
    );
    fireEvent.click(await within(lots).findByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(api.listLots).toHaveBeenLastCalledWith(
        'workspace-a',
        expect.objectContaining({ cursor: 'next/lot' }),
        expect.any(AbortSignal),
      ),
    );
    fireEvent.click(await within(lots).findByRole('button', { name: 'Previous' }));
    await waitFor(() =>
      expect(api.listLots).toHaveBeenLastCalledWith(
        'workspace-a',
        expect.not.objectContaining({ cursor: expect.anything() }),
        expect.any(AbortSignal),
      ),
    );
  });

  it('submits ingredient filters and loads a selected item with the keyboard', async () => {
    vi.mocked(api.listIngredients).mockResolvedValue({
      items: [ingredient],
      next_cursor: 'next/ingredient',
    });
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const section = screen.getByRole('region', { name: 'Ingredients' });
    const button = await within(section).findByRole('button', {
      name: 'Select ingredient: Cascade',
    });
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    await waitFor(() =>
      expect(api.getIngredient).toHaveBeenCalledWith(
        'workspace-a',
        'ingredient-1',
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(within(section).getByLabelText('Kind'), { target: { value: 'hop' } });
    fireEvent.change(within(section).getByLabelText('Source'), { target: { value: 'library' } });
    fireEvent.change(within(section).getByLabelText('Updated since'), {
      target: { value: '2026-11-20T10:00' },
    });
    fireEvent.change(within(section).getByLabelText('Sort'), { target: { value: '-name' } });
    fireEvent.click(within(section).getByLabelText('Include deleted'));
    fireEvent.click(within(section).getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(api.listIngredients).toHaveBeenLastCalledWith(
        'workspace-a',
        {
          q: '',
          kind: 'hop',
          source: 'library',
          updated_since: new Date('2026-11-20T10:00').toISOString(),
          include_deleted: true,
          sort: '-name',
          limit: 50,
        },
        expect.any(AbortSignal),
      ),
    );
    expect(screen.queryByText('US')).not.toBeInTheDocument();
    fireEvent.click(await within(section).findByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(api.listIngredients).toHaveBeenLastCalledWith(
        'workspace-a',
        expect.objectContaining({ cursor: 'next/ingredient' }),
        expect.any(AbortSignal),
      ),
    );
    fireEvent.click(await within(section).findByRole('button', { name: 'Previous' }));
    await waitFor(() =>
      expect(api.listIngredients).toHaveBeenLastCalledWith(
        'workspace-a',
        expect.not.objectContaining({ cursor: expect.anything() }),
        expect.any(AbortSignal),
      ),
    );
  });

  it('shows empty and error states independently', async () => {
    vi.mocked(api.getTotals).mockRejectedValue(new Error('failed'));
    vi.mocked(api.listLots).mockResolvedValue({ items: [], next_cursor: null });
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    expect(
      await within(screen.getByRole('region', { name: 'Inventory' })).findByText('Error'),
    ).toBeInTheDocument();
    expect(
      await within(screen.getByRole('region', { name: 'Lots' })).findByText('Empty'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Select ingredient: Cascade' }),
    ).toBeInTheDocument();
  });

  it('does not request data without module access', () => {
    render(<InventoryReadView workspaceId="workspace-a" canRead={false} labels={labels} />);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(api.getTotals).not.toHaveBeenCalled();
    expect(api.listLots).not.toHaveBeenCalled();
    expect(api.listIngredients).not.toHaveBeenCalled();
  });

  it('discards late results from an old workspace and removes data when access is revoked', async () => {
    let resolveOld: (value: api.Totals) => void = () => {};
    const oldSignals: AbortSignal[] = [];
    vi.mocked(api.getTotals).mockImplementation((workspaceId, signal) =>
      workspaceId === 'workspace-a'
        ? new Promise((resolve) => {
            resolveOld = resolve;
            if (signal) oldSignals.push(signal);
          })
        : Promise.resolve({ items: [], warnings: [] }),
    );
    const view = render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const oldLotSignal = vi.mocked(api.listLots).mock.calls[0]?.[2];
    const oldIngredientSignal = vi.mocked(api.listIngredients).mock.calls[0]?.[2];
    view.rerender(<InventoryReadView workspaceId="workspace-b" canRead labels={labels} />);
    resolveOld(totals);
    expect(oldSignals[0]?.aborted).toBe(true);
    expect(oldLotSignal?.aborted).toBe(true);
    expect(oldIngredientSignal?.aborted).toBe(true);
    await waitFor(() =>
      expect(api.getTotals).toHaveBeenCalledWith('workspace-b', expect.any(AbortSignal)),
    );
    expect(screen.queryByText('Cascade: -2 kg')).not.toBeInTheDocument();
    view.rerender(<InventoryReadView workspaceId="workspace-b" canRead={false} labels={labels} />);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Cascade')).not.toBeInTheDocument();
  });
});
