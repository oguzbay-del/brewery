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

function show() {
  render(<IngredientUsage workspaceId="ws" ingredientId="ingredient-1" />);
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
