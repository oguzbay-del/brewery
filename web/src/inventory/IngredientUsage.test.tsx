import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { setLocale } from '../i18n/locale';
import * as api from './api';
import { IngredientUsage } from './IngredientUsage';

vi.mock('./api');
vi.mock('../modules/ModulesProvider', () => ({ useModuleAccess: () => 'on' }));

const recipe = (id: string, name: string): api.IngredientRecipe => ({
  recipe_id: id,
  name,
  version_id: `${id}-v1`,
  version_number: 1,
  status: 'approved',
  lines: [
    { usage: 'dry_hop', amount: 0.06, unit: 'kg', time_min: 10 },
    { usage: 'primary', amount: 2, unit: 'pack', time_min: null },
  ],
});

function show(kind = 'misc') {
  render(<IngredientUsage workspaceId="ws" ingredientId="ingredient-1" kind={kind} />);
}

beforeEach(() => {
  setLocale('en');
  vi.resetAllMocks();
  vi.mocked(api.getTotals).mockResolvedValue({
    items: [
      {
        ingredient_id: 'ingredient-1',
        ingredient_name: 'Citra',
        ingredient_kind: 'hop',
        quantity: 2.4,
        cached_quantity: 2.4,
        lots: 2,
        unit: 'kg',
      },
    ],
    warnings: [],
  });
  vi.mocked(api.listIngredientRecipes).mockResolvedValue({
    items: [recipe('r1', 'Pale ale')],
    next_cursor: null,
  });
  vi.mocked(api.listIngredientSubstitutes).mockResolvedValue({
    items: [
      { ingredient_id: 'ingredient-1', name: 'Willamette', origin: 'US' },
      { ingredient_id: 'ingredient-2', name: 'Newport', origin: null },
    ],
  });
});

describe('IngredientUsage', () => {
  it('shows the stock total and the recipes with their lines', async () => {
    show();
    expect(await screen.findByText('2.4 kg')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Pale ale' })).toHaveAttribute(
      'href',
      '#/recipes/r1',
    );
    expect(screen.getByText('Dry hop 0.06 kg, Primary fermentation 2 pack')).toBeInTheDocument();
  });

  it('shows the substitutes of a hop with their stock', async () => {
    show('hop');
    expect(await screen.findByText('Willamette')).toBeInTheDocument();
    expect(await screen.findByText('2.4 kg in stock')).toBeInTheDocument();
    expect(screen.getByText('Newport').parentElement).toHaveTextContent('not in stock');
    expect(api.getTotals).toHaveBeenCalledTimes(1);
  });

  it('keeps the substitutes without a stock text when the totals fail', async () => {
    vi.mocked(api.getTotals).mockRejectedValue(new ApiError(500, null));
    show('hop');
    expect(await screen.findByText('Willamette')).toBeInTheDocument();
    expect(await screen.findByText('The stock could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText('not in stock')).not.toBeInTheDocument();
  });

  it('says so when the source names no substitute, in Turkish too', async () => {
    setLocale('tr');
    vi.mocked(api.listIngredientSubstitutes).mockResolvedValue({ items: [] });
    show('hop');
    expect(await screen.findByText('Kaynak bu hop için ikame vermiyor.')).toBeInTheDocument();
  });

  it('tries the substitutes again after an error', async () => {
    vi.mocked(api.listIngredientSubstitutes).mockRejectedValueOnce(new ApiError(500, null));
    show('hop');
    expect(await screen.findByText('The substitutes could not be loaded.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Willamette')).toBeInTheDocument();
  });

  it('does not ask for substitutes of another kind', async () => {
    show('yeast');
    expect(await screen.findByText('2.4 kg')).toBeInTheDocument();
    expect(api.listIngredientSubstitutes).not.toHaveBeenCalled();
  });

  it('reads the next page on request and keeps the first one', async () => {
    vi.mocked(api.listIngredientRecipes)
      .mockResolvedValueOnce({ items: [recipe('r1', 'Pale ale')], next_cursor: 'c1' })
      .mockResolvedValueOnce({ items: [recipe('r2', 'Stout')], next_cursor: null });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'More recipes' }));
    expect(await screen.findByRole('link', { name: 'Stout' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pale ale' })).toBeInTheDocument();
    expect(vi.mocked(api.listIngredientRecipes).mock.calls[1]?.[2]).toEqual({ cursor: 'c1' });
  });

  it('tries the read again after an error', async () => {
    vi.mocked(api.listIngredientRecipes).mockRejectedValueOnce(new ApiError(500, null));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Pale ale' })).toBeInTheDocument();
  });

  it('leaves the recipes out without the permission', async () => {
    vi.mocked(api.listIngredientRecipes).mockRejectedValue(new ApiError(403, null));
    show();
    expect(await screen.findByText('2.4 kg')).toBeInTheDocument();
    expect(screen.queryByText('Used in recipes')).not.toBeInTheDocument();
  });
});
