import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { updateIngredient, type Ingredient } from './api';
import { IngredientEdit } from './IngredientEdit';

vi.mock('./api', () => ({ updateIngredient: vi.fn() }));

const ingredient = {
  id: 'i1',
  source: 'user',
  name: 'Own hop',
  manufacturer: null,
  origin: 'US',
  notes: null,
  version: 3,
} as Ingredient;

function setup(source = 'user') {
  const onReload = vi.fn();
  render(
    <IngredientEdit workspaceId="w" ingredient={{ ...ingredient, source }} onReload={onReload} />,
  );
  return onReload;
}

const edit = () => fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('IngredientEdit', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('demleme.locale', 'en');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('has no button for a library ingredient', () => {
    setup('library');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends only the changed fields with the version', async () => {
    vi.mocked(updateIngredient).mockResolvedValue(ingredient);
    const onReload = setup();
    edit();
    fireEvent.change(screen.getByRole('textbox', { name: 'Origin' }), { target: { value: ' ' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), {
      target: { value: 'fresh' },
    });
    save();
    await waitFor(() => expect(onReload).toHaveBeenCalledWith(true));
    expect(updateIngredient).toHaveBeenCalledWith('w', 'i1', { origin: null, notes: 'fresh' }, 3);
  });

  it('loads the ingredient again after a version conflict', async () => {
    vi.mocked(updateIngredient).mockRejectedValue(new ApiError(412, null));
    const onReload = setup();
    edit();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'New' } });
    save();
    await waitFor(() => expect(onReload).toHaveBeenCalledWith(false));
  });

  it('shows that the ingredient changed', () => {
    render(<IngredientEdit workspaceId="w" ingredient={ingredient} stale onReload={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('changed');
  });
});
