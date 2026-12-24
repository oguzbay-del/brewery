import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ImportRecipe } from './api';

const inventory = vi.hoisted(() => ({ listIngredients: vi.fn() }));
vi.mock('../inventory/api', () => inventory);
const imports = vi.hoisted(() => ({
  IMPORT_FORMATS: ['BeerXML'],
  createImport: vi.fn(),
  applyImport: vi.fn(),
  getImport: vi.fn(),
  newIdempotencyKey: vi.fn(),
  errorMessage: () => '',
}));
vi.mock('./api', () => imports);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import { ApiError } from '../api/errors';
import ImportScreen from './ImportScreen';

const recipe: ImportRecipe = {
  index: 0,
  name: 'Hazy IPA',
  kind: 'all_grain',
  source: {},
  lines: [1, 1, 0, 0],
  warnings: [],
  matches: [
    {
      section: 'fermentables',
      index: 0,
      name: 'Pilsner malt',
      ingredient_id: 'malt-1',
      ingredient_name: 'Pilsner malt',
      ingredient_manufacturer: 'Weyermann',
      decision: 'matched',
    },
    { section: 'hops', index: 0, name: 'Mosaic Cryo', decision: 'kept_file_values' },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  let key = 0;
  imports.newIdempotencyKey.mockImplementation(() => `key-${(key += 1)}`);
  imports.createImport.mockResolvedValue({
    id: 'imp-1',
    format: 'beerxml',
    status: 'parsed',
    recipes: [recipe],
    equipment: [],
    warnings: [],
  });
  imports.applyImport.mockResolvedValue({ recipes: [{}] });
  inventory.listIngredients.mockResolvedValue({ items: [{ id: 'hop-2', name: 'Mosaic' }] });
});

afterEach(cleanup);

async function upload() {
  render(<ImportScreen workspaceId="ws-1" />);
  const file = new File(['<recipes/>'], 'a.xml', { type: 'text/xml' });
  fireEvent.change(screen.getByLabelText('Recipe file'), { target: { files: [file] } });
  fireEvent.submit(screen.getByTestId('import-form'));
  await screen.findByTestId('import-matches');
}

async function apply() {
  fireEvent.click(screen.getByTestId('import-apply'));
  await waitFor(() => expect(imports.applyImport).toHaveBeenCalled());
  return imports.applyImport.mock.calls[0]?.[3] as unknown;
}

const shown = {
  recipes: [
    {
      index: 0,
      ingredients: [
        { section: 'fermentables', index: 0, ingredient_id: 'malt-1' },
        { section: 'hops', index: 0, ingredient_id: null },
      ],
    },
  ],
};

describe('ImportScreen ingredient matching', () => {
  it('shows the match of each line and sends the shown records', async () => {
    await upload();
    expect(screen.getByText(/Library: Pilsner malt · Weyermann/)).toBeTruthy();
    expect(screen.getByText('Ingredients to check: 1')).toBeTruthy();
    expect(await apply()).toEqual(shown);
  });

  it('sends the chosen ingredient and the unlinked line', async () => {
    await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Change: Mosaic Cryo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mosaic' }));
    expect(screen.getByText(/Your choice: Mosaic/)).toBeTruthy();
    expect(screen.getByText('No ingredient needs a check.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change: Pilsner malt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use the file values' }));
    expect(inventory.listIngredients.mock.calls[0]?.[1]).toEqual({ kind: 'hop', q: '', limit: 20 });
    expect(await apply()).toEqual({
      recipes: [
        {
          index: 0,
          ingredients: [
            { section: 'fermentables', index: 0, ingredient_id: null },
            { section: 'hops', index: 0, ingredient_id: 'hop-2' },
          ],
        },
      ],
    });
  });

  it('reads the preview again when a shown record is gone, and keeps the other choices', async () => {
    imports.applyImport.mockRejectedValueOnce(
      new ApiError(422, {
        code: 'validation_failed',
        errors: [{ field: '/recipes/0/ingredients/0/ingredient_id', code: 'not_found' }],
      } as never),
    );
    imports.getImport.mockResolvedValue({
      id: 'imp-1',
      format: 'beerxml',
      status: 'parsed',
      recipes: [
        {
          ...recipe,
          matches: [
            {
              section: 'fermentables',
              index: 0,
              name: 'Pilsner malt',
              decision: 'kept_file_values',
            },
            recipe.matches[1],
          ],
        },
      ],
      equipment: [],
      warnings: [],
    });
    await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Change: Mosaic Cryo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mosaic' }));
    fireEvent.click(screen.getByTestId('import-apply'));

    expect(
      await screen.findByText('This ingredient no longer exists. Check this line.'),
    ).toBeTruthy();
    expect(imports.getImport).toHaveBeenCalledWith('ws-1', 'imp-1');
    expect(screen.getByText(/Your choice: Mosaic/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('import-apply'));
    await waitFor(() => expect(imports.applyImport).toHaveBeenCalledTimes(2));
    expect(imports.applyImport.mock.calls[1]?.[3]).toEqual({
      recipes: [
        {
          index: 0,
          ingredients: [
            { section: 'fermentables', index: 0, ingredient_id: null },
            { section: 'hops', index: 0, ingredient_id: 'hop-2' },
          ],
        },
      ],
    });
    expect(imports.applyImport.mock.calls[1]?.[2]).not.toBe(
      imports.applyImport.mock.calls[0]?.[2],
    );
  });

  it('goes back to the proposed match', async () => {
    await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Change: Pilsner malt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use the file values' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change: Pilsner malt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to the proposed match' }));
    expect(await apply()).toEqual(shown);
  });
});
