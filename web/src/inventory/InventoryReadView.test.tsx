import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { InventoryReadView, type InventoryLabels } from './InventoryReadView';
import * as api from './api';
import { setLocale } from '../i18n/locale';

vi.mock('./api');
const moduleAccess = vi.hoisted(() => ({ value: 'on' }));
vi.mock('../modules/ModulesProvider', () => ({ useModuleAccess: () => moduleAccess.value }));

const labels: InventoryLabels = {
  inventory: 'Inventory',
  lots: 'Lots',
  ingredients: 'Ingredients',
  ingredientDetail: 'Ingredient detail',
  loading: 'Loading',
  empty: 'Empty',
  error: 'Error',
  unavailable: 'Unavailable',
  denied: 'Access denied',
  notFound: 'Not found',
  retry: 'Retry',
  all: 'All',
  unknown: 'Unknown',
  kinds: { fermentable: 'Malt', hop: 'Hops', yeast: 'Yeast', misc: 'Other' },
  sources: { library: 'Shared', user: 'Custom' },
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
  detailFields: { alpha_pct: 'Alpha acid', is_liquid: 'Liquid' },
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
  moduleAccess.value = 'on';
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
  vi.mocked(api.listIngredientRecipes).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(api.listIngredientSubstitutes).mockResolvedValue({ items: [] });
});

describe('InventoryReadView', () => {
  it('writes amounts in the number format of the locale, the warning with its unit', async () => {
    setLocale('tr');
    vi.mocked(api.getTotals).mockResolvedValue({
      items: [{ ...totals.items[0]!, quantity: -1234.5, unit: 'kg' }],
      warnings: [{ ...totals.warnings[0]!, quantity: -1234.5 }],
    });
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    await screen.findByText('Negative stock');
    expect(screen.getAllByText('Cascade: -1.234,5 kg')).toHaveLength(2);
    setLocale('en');
  });

  it('shows server quantities, units and warnings without prices, and loads details', async () => {
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    expect(await screen.findByText('Negative stock')).toBeInTheDocument();
    expect(screen.getAllByText('Cascade: -2 kg')).toHaveLength(2); // warning and total
    expect(await screen.findByText('Cascade — L1: -2 kg')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Select ingredient: Cascade' }));
    expect(await screen.findByText('US')).toBeInTheDocument();
    expect(screen.getAllByText('Hops').length).toBeGreaterThan(0);
    expect(
      within(screen.getByRole('region', { name: 'Ingredient detail' })).getByText('Shared'),
    ).toBeInTheDocument();
    expect(screen.getByText('5.5')).toBeInTheDocument();
    expect(screen.queryByText('99')).not.toBeInTheDocument();
    expect(screen.queryByText('12')).not.toBeInTheDocument();
  });

  it('shows the detail fields of the selected ingredient', async () => {
    vi.mocked(api.getIngredient).mockResolvedValue({
      ...ingredient,
      manufacturer: 'Yakima Chief',
      notes: 'Citrus',
      detail: { alpha_pct: 5.5, is_liquid: false } as unknown as api.Ingredient['detail'],
    });
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Select ingredient: Cascade' }));
    const detail = await screen.findByRole('region', { name: 'Ingredient detail' });
    expect(await within(detail).findByText('Yakima Chief')).toBeInTheDocument();
    expect(within(detail).getByText('Manufacturer')).toBeInTheDocument();
    expect(within(detail).getByText('Citrus')).toBeInTheDocument();
    expect(within(detail).getByText('Alpha acid')).toBeInTheDocument();
    expect(within(detail).getByText('5.5')).toBeInTheDocument();
    expect(within(detail).getByText('Liquid')).toBeInTheDocument();
    expect(within(detail).getByText('No')).toBeInTheDocument();
    expect(within(detail).queryByText('12')).not.toBeInTheDocument();
  });

  it('links each lot to its traceability screen', async () => {
    setLocale('en');
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    expect(await screen.findByRole('link', { name: 'Trace lot L1' })).toHaveAttribute(
      'href',
      '#/lots/lot-1/traceability?name=L1',
    );
  });

  it('hides the traceability link when the production module is off', async () => {
    moduleAccess.value = 'off';
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    await screen.findByText('Cascade — L1: -2 kg');
    expect(screen.queryByRole('link', { name: /Trace lot/ })).not.toBeInTheDocument();
  });

  it('submits filters and follows the lot cursor', async () => {
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const lots = screen.getByRole('region', { name: 'Lots' });
    await within(lots).findByText('Cascade — L1: -2 kg');
    fireEvent.change(within(lots).getByLabelText('Search'), { target: { value: 'Cascade' } });
    // The filter shows the ingredient names, not identifiers.
    fireEvent.focus(within(lots).getByLabelText('Ingredient of the lot'));
    await within(lots).findByRole('option', { name: 'Cascade' });
    fireEvent.change(within(lots).getByLabelText('Ingredient of the lot'), {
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
    expect(screen.queryByText('Empty')).not.toBeInTheDocument();
    expect(api.getTotals).not.toHaveBeenCalled();
    expect(api.listLots).not.toHaveBeenCalled();
    expect(api.listIngredients).not.toHaveBeenCalled();
  });

  it('uses localized filter options and a safe fallback for unknown enum values', async () => {
    const unknown = { ...ingredient, kind: '__proto__', source: 'future-source' };
    vi.mocked(api.listIngredients).mockResolvedValue({ items: [unknown], next_cursor: null });
    vi.mocked(api.getIngredient).mockResolvedValue(unknown);
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const section = screen.getByRole('region', { name: 'Ingredients' });
    expect(within(section).getByRole('option', { name: 'Hops' })).toHaveValue('hop');
    expect(within(section).getByRole('option', { name: 'Shared' })).toHaveValue('library');
    fireEvent.click(
      await within(section).findByRole('button', { name: 'Select ingredient: Cascade' }),
    );
    const detail = await within(section).findByRole('region', { name: 'Ingredient detail' });
    await waitFor(() => expect(within(detail).getAllByText('Unknown')).toHaveLength(2));
    expect(within(section).getByText(/— Unknown/)).toBeInTheDocument();
    expect(within(section).queryByText('__proto__')).not.toBeInTheDocument();
    expect(within(section).queryByText('future-source')).not.toBeInTheDocument();
  });

  it('shows the not found state for a missing ingredient and retries', async () => {
    vi.mocked(api.getIngredient).mockRejectedValueOnce(new ApiError(404, null));
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const section = screen.getByRole('region', { name: 'Ingredients' });
    fireEvent.click(
      await within(section).findByRole('button', { name: 'Select ingredient: Cascade' }),
    );
    const detail = await within(section).findByRole('region', { name: 'Ingredient detail' });
    expect(await within(detail).findByText('Not found')).toBeInTheDocument();
    expect(within(detail).queryByText('US')).not.toBeInTheDocument();
    fireEvent.click(within(detail).getByRole('button', { name: 'Retry' }));
    expect(await within(detail).findByText('US')).toBeInTheDocument();
  });

  it('retries all failed requests and distinguishes forbidden responses', async () => {
    vi.mocked(api.getTotals).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(api.listLots).mockRejectedValueOnce(new ApiError(403, null));
    vi.mocked(api.listIngredients).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(api.getIngredient).mockRejectedValueOnce(new Error('offline'));
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const inventory = screen.getByRole('region', { name: 'Inventory' });
    const lots = screen.getByRole('region', { name: 'Lots' });
    const ingredients = screen.getByRole('region', { name: 'Ingredients' });
    expect(await within(lots).findByText('Access denied')).toBeInTheDocument();
    expect(within(lots).queryByText('Empty')).not.toBeInTheDocument();
    fireEvent.click(await within(inventory).findByRole('button', { name: 'Retry' }));
    fireEvent.click(within(lots).getByRole('button', { name: 'Retry' }));
    fireEvent.click(await within(ingredients).findByRole('button', { name: 'Retry' }));
    expect(await within(inventory).findAllByText('Cascade: -2 kg')).toHaveLength(2);
    expect(await within(lots).findByText('Cascade — L1: -2 kg')).toBeInTheDocument();
    fireEvent.click(
      await within(ingredients).findByRole('button', { name: 'Select ingredient: Cascade' }),
    );
    const detail = screen.getByRole('region', { name: 'Ingredient detail' });
    fireEvent.click(await within(detail).findByRole('button', { name: 'Retry' }));
    expect(await within(detail).findByText('US')).toBeInTheDocument();
  });

  it('reapplies identical filters after an error', async () => {
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const lots = screen.getByRole('region', { name: 'Lots' });
    await within(lots).findByText('Cascade — L1: -2 kg');
    fireEvent.click(within(lots).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(api.listLots).toHaveBeenCalledTimes(2));
    vi.mocked(api.listLots).mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(within(lots).getByRole('button', { name: 'Apply' }));
    await within(lots).findByText('Error');
    fireEvent.click(within(lots).getByRole('button', { name: 'Apply' }));
    expect(await within(lots).findByText('Cascade — L1: -2 kg')).toBeInTheDocument();
    expect(api.listLots).toHaveBeenCalledTimes(4);
  });

  it.each(['lots', 'ingredients'] as const)('stops repeated cursor cycles for %s', async (type) => {
    const nextPage = (cursor: string | undefined) => ({
      items: [],
      next_cursor: cursor === 'b' ? 'a' : cursor === 'a' ? 'b' : 'a',
    });
    if (type === 'lots') {
      vi.mocked(api.listLots).mockImplementation((_workspace, query) =>
        Promise.resolve(nextPage(query.cursor)),
      );
    } else {
      vi.mocked(api.listIngredients).mockImplementation((_workspace, query) =>
        Promise.resolve(nextPage(query.cursor)),
      );
    }
    const mock = type === 'lots' ? vi.mocked(api.listLots) : vi.mocked(api.listIngredients);
    render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    const section = screen.getByRole('region', { name: type === 'lots' ? 'Lots' : 'Ingredients' });
    fireEvent.click(await within(section).findByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(mock).toHaveBeenCalledWith(
        'workspace-a',
        expect.objectContaining({ cursor: 'a' }),
        expect.any(AbortSignal),
      ),
    );
    const second = await within(section).findByRole('button', { name: 'Next' });
    expect(second).toBeEnabled();
    fireEvent.click(second);
    await waitFor(() =>
      expect(mock).toHaveBeenCalledWith(
        'workspace-a',
        expect.objectContaining({ cursor: 'b' }),
        expect.any(AbortSignal),
      ),
    );
    await waitFor(() =>
      expect(within(section).getByRole('button', { name: 'Next' })).toBeDisabled(),
    );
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
    expect(screen.queryAllByText('Cascade: -2 kg')).toHaveLength(0);
    view.rerender(<InventoryReadView workspaceId="workspace-b" canRead={false} labels={labels} />);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Cascade')).not.toBeInTheDocument();
  });

  it('links a lot to the stock correction only with the permission', async () => {
    setLocale('en');
    const view = render(<InventoryReadView workspaceId="workspace-a" canRead labels={labels} />);
    await within(screen.getByRole('region', { name: 'Lots' })).findByText(/L1: /);
    expect(screen.queryByRole('link', { name: 'Correct: L1' })).not.toBeInTheDocument();
    view.rerender(
      <InventoryReadView workspaceId="workspace-a" canRead canCorrectStock labels={labels} />,
    );
    expect(await screen.findByRole('link', { name: 'Correct: L1' })).toHaveAttribute(
      'href',
      '#/stock/receiving?lot=lot-1',
    );
  });

  it('deletes an own ingredient after the confirmation; a library ingredient has no action', async () => {
    setLocale('en');
    vi.mocked(api.deleteIngredient).mockResolvedValue(undefined);
    const view = render(
      <InventoryReadView workspaceId="workspace-a" canRead canEditIngredients labels={labels} />,
    );
    const open = () =>
      screen
        .findByRole('button', { name: 'Select ingredient: Cascade' })
        .then((button) => fireEvent.click(button));
    await open();
    await screen.findByText('Shared', { selector: 'dd' });
    expect(screen.queryByRole('button', { name: 'Delete: Cascade' })).not.toBeInTheDocument();
    view.unmount();

    vi.mocked(api.getIngredient).mockResolvedValue({ ...ingredient, source: 'user', version: 7 });
    render(
      <InventoryReadView workspaceId="workspace-a" canRead canEditIngredients labels={labels} />,
    );
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete: Cascade' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Cascade?' });
    expect(api.deleteIngredient).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/Cascade was deleted/)).toBeInTheDocument();
    expect(api.deleteIngredient).toHaveBeenCalledWith('workspace-a', 'ingredient-1', 7);
    expect(screen.queryByRole('region', { name: 'Ingredient detail' })).not.toBeInTheDocument();
  });
});
