import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ShoppingList, type ShoppingListLabels } from './ShoppingList';
import { listShoppingItems } from './shoppingListApi';
vi.mock('./shoppingListApi', () => ({ listShoppingItems: vi.fn() }));
const labels: ShoppingListLabels = {
  title: 'Shopping',
  unavailable: 'Unavailable',
  loading: 'Loading',
  empty: 'Empty',
  error: 'Error',
  denied: 'Denied',
  retry: 'Retry',
  next: 'Next',
  previous: 'Previous',
  checked: 'Bought',
  unchecked: 'Open',
};
const page = (name: string, next: string | null = null) => ({
  items: [
    {
      id: name,
      ingredient_id: 'i',
      ingredient_name: name,
      quantity: 2,
      unit: 'kg',
      source_recipe_version_id: null,
      checked: false,
      created_at: '',
      updated_at: '',
      version: 1,
    },
  ],
  next_cursor: next,
});
beforeEach(() => vi.resetAllMocks());
describe('ShoppingList', () => {
  it('pages and resets when the workspace changes', async () => {
    vi.mocked(listShoppingItems)
      .mockResolvedValueOnce(page('Malt', 'cursor'))
      .mockResolvedValueOnce(page('Hops'))
      .mockResolvedValueOnce(page('Yeast'));
    const view = render(<ShoppingList workspaceId="one" canRead labels={labels} />);
    expect(await screen.findByText(/Malt: 2 kg/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(/Hops/)).toBeInTheDocument();
    expect(listShoppingItems).toHaveBeenLastCalledWith('one', 'cursor', expect.any(AbortSignal));
    view.rerender(<ShoppingList workspaceId="two" canRead labels={labels} />);
    expect(await screen.findByText(/Yeast/)).toBeInTheDocument();
    expect(listShoppingItems).toHaveBeenLastCalledWith('two', undefined, expect.any(AbortSignal));
  });
  it('handles errors and retries, and does not request without permission', async () => {
    vi.mocked(listShoppingItems)
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    const view = render(<ShoppingList workspaceId="one" canRead labels={labels} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Error');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Empty')).toBeInTheDocument();
    view.rerender(<ShoppingList workspaceId="two" canRead={false} labels={labels} />);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    await waitFor(() => expect(listShoppingItems).toHaveBeenCalledTimes(2));
  });
});
