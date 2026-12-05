import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ShoppingList, type ShoppingListLabels } from './ShoppingList';
import { listShoppingItems, updateShoppingItem } from './shoppingListApi';
vi.mock('./shoppingListApi', () => ({ listShoppingItems: vi.fn(), updateShoppingItem: vi.fn() }));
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
  toggleChecked: 'Mark bought',
  toggleUnchecked: 'Mark open',
  updateError: 'Could not update',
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

  it('sends a versioned checked patch and updates the row from the response', async () => {
    vi.mocked(listShoppingItems).mockResolvedValue(page('Malt'));
    vi.mocked(updateShoppingItem).mockResolvedValue({
      ...page('Malt').items[0]!,
      checked: true,
      version: 2,
    });
    render(<ShoppingList workspaceId="one" canRead canEdit labels={labels} />);
    await screen.findByText(/Malt: 2 kg/);
    fireEvent.click(screen.getByRole('button', { name: 'Malt: Mark bought' }));
    expect(updateShoppingItem).toHaveBeenCalledWith('one', 'Malt', true, 1);
    expect(await screen.findByText(/Bought/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Malt: Mark open' })).toBeInTheDocument();
  });

  it('prevents duplicate actions and preserves the old state on failure', async () => {
    vi.mocked(listShoppingItems).mockResolvedValue(page('Malt'));
    let rejectUpdate!: (error: Error) => void;
    vi.mocked(updateShoppingItem).mockReturnValue(
      new Promise((_, reject) => {
        rejectUpdate = reject;
      }),
    );
    render(<ShoppingList workspaceId="one" canRead canEdit labels={labels} />);
    await screen.findByText(/Malt: 2 kg/);
    const button = screen.getByRole('button', { name: 'Malt: Mark bought' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(updateShoppingItem).toHaveBeenCalledTimes(1);
    rejectUpdate(new Error('failed'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update');
    expect(screen.getByText(/Open/)).toBeInTheDocument();
  });

  it('does not apply an old workspace response to the new workspace', async () => {
    vi.mocked(listShoppingItems)
      .mockResolvedValueOnce(page('Malt'))
      .mockResolvedValueOnce(page('Hops'));
    let resolveUpdate!: (value: ReturnType<typeof page>['items'][number]) => void;
    vi.mocked(updateShoppingItem).mockReturnValue(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    const view = render(<ShoppingList workspaceId="one" canRead canEdit labels={labels} />);
    await screen.findByText(/Malt: 2 kg/);
    fireEvent.click(screen.getByRole('button', { name: 'Malt: Mark bought' }));
    view.rerender(<ShoppingList workspaceId="two" canRead canEdit labels={labels} />);
    expect(await screen.findByText(/Hops/)).toBeInTheDocument();
    resolveUpdate({ ...page('Malt').items[0]!, checked: true, version: 2 });
    await waitFor(() => expect(screen.queryByText(/Bought/)).not.toBeInTheDocument());
  });

  it('keeps the default read-only behavior', async () => {
    vi.mocked(listShoppingItems).mockResolvedValue(page('Malt'));
    render(<ShoppingList workspaceId="one" canRead labels={labels} />);
    await screen.findByText(/Malt: 2 kg/);
    expect(screen.queryByRole('button', { name: 'Malt: Mark bought' })).not.toBeInTheDocument();
  });
});
