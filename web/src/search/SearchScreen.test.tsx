import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchHit } from './api';
import SearchScreen, { type SearchLabels } from './SearchScreen';

const api = vi.hoisted(() => ({ searchWorkspace: vi.fn() }));
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  searchWorkspace: api.searchWorkspace,
}));

const labels: SearchLabels = {
  title: 'Search',
  query: 'Query',
  category: 'Category',
  all: 'All',
  categories: { recipe: 'Recipes', batch: 'Batches', ingredient: 'Ingredients', stock: 'Stock' },
  initial: 'Enter a query',
  loading: 'Loading',
  empty: 'No results',
  results: 'Results',
  error: 'Search failed',
  retry: 'Retry',
  queryTooLong: 'Query is too long',
};

const hit = (type: SearchHit['type'], id: string): SearchHit => ({
  type,
  id,
  title: id,
  subtitle: `${id} subtitle`,
  rank: 1,
});

function deferred() {
  let resolve!: (value: { items: SearchHit[] }) => void;
  const promise = new Promise<{ items: SearchHit[] }>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  api.searchWorkspace.mockReset();
});
afterEach(() => cleanup());

describe('SearchScreen', () => {
  it('groups all supported results and returns the selected hit', async () => {
    const items = [
      hit('recipe', 'one'),
      hit('batch', 'two'),
      hit('ingredient', 'three'),
      hit('stock', 'four'),
    ];
    api.searchWorkspace.mockResolvedValue({ items });
    const onSelect = vi.fn();
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={onSelect} />);
    expect(screen.getByText('Enter a query')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Query'), { target: { value: '  citra  ' } });
    expect(await screen.findByText('one subtitle')).toBeInTheDocument();
    expect(api.searchWorkspace).toHaveBeenCalledWith('ws', 'citra', 'all', expect.any(AbortSignal));
    for (const name of Object.values(labels.categories)) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
    const button = screen.getByRole('button', { name: 'four four subtitle' });
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onSelect).toHaveBeenCalledWith(items[3]);
  });

  it('sends category changes and shows empty results', async () => {
    api.searchWorkspace.mockResolvedValue({ items: [] });
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Query'), { target: { value: 'ale' } });
    await screen.findByText('No results');
    for (const type of ['recipe', 'batch', 'ingredient', 'stock']) {
      fireEvent.change(screen.getByLabelText('Category'), { target: { value: type } });
      await waitFor(() =>
        expect(api.searchWorkspace).toHaveBeenLastCalledWith(
          'ws',
          'ale',
          type,
          expect.any(AbortSignal),
        ),
      );
    }
  });

  it('hides old workspace results immediately and ignores a late response', async () => {
    const first = deferred();
    const second = deferred();
    api.searchWorkspace
      .mockReturnValue(new Promise(() => {}))
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { rerender } = render(
      <SearchScreen workspaceId="a" labels={labels} onSelect={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Query'), { target: { value: 'ale' } });
    const firstSignal = api.searchWorkspace.mock.calls[0]![3] as AbortSignal;
    rerender(<SearchScreen workspaceId="b" labels={labels} onSelect={vi.fn()} />);
    expect(firstSignal.aborted).toBe(true);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    await act(async () => second.resolve({ items: [hit('batch', 'new workspace')] }));
    await act(async () => first.resolve({ items: [hit('recipe', 'old workspace')] }));
    expect(screen.getByText('new workspace')).toBeInTheDocument();
    expect(screen.queryByText('old workspace')).not.toBeInTheDocument();
    rerender(<SearchScreen workspaceId="a" labels={labels} onSelect={vi.fn()} />);
    expect(screen.queryByText('new workspace')).not.toBeInTheDocument();
    expect(screen.getByText('Loading')).toBeInTheDocument();
    rerender(<SearchScreen workspaceId="b" labels={labels} onSelect={vi.fn()} />);
    expect(screen.queryByText('new workspace')).not.toBeInTheDocument();
    expect(screen.getByText('Loading')).toBeInTheDocument();
  });

  it('ignores out-of-order queries and aborts when cleared', async () => {
    const first = deferred();
    const second = deferred();
    api.searchWorkspace.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    const input = screen.getByLabelText('Query');
    fireEvent.change(input, { target: { value: 'old' } });
    const firstSignal = api.searchWorkspace.mock.calls[0]![3] as AbortSignal;
    fireEvent.change(input, { target: { value: 'new' } });
    const secondSignal = api.searchWorkspace.mock.calls[1]![3] as AbortSignal;
    expect(firstSignal.aborted).toBe(true);
    await act(async () => second.resolve({ items: [hit('recipe', 'new')] }));
    await act(async () => first.resolve({ items: [hit('recipe', 'old')] }));
    expect(screen.queryByText('old')).not.toBeInTheDocument();
    expect(screen.getByText('new')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '' } });
    expect(secondSignal.aborted).toBe(true);
    expect(screen.queryByText('new')).not.toBeInTheDocument();
  });

  it('retries failures and rejects queries over the server limit', async () => {
    api.searchWorkspace
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [] });
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    const input = screen.getByLabelText('Query');
    fireEvent.change(input, { target: { value: 'ale' } });
    await screen.findByText('Search failed');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('No results');
    expect(api.searchWorkspace).toHaveBeenCalledTimes(2);
    fireEvent.change(input, { target: { value: 'x'.repeat(201) } });
    expect(screen.getByRole('alert')).toHaveTextContent('Query is too long');
    expect(api.searchWorkspace).toHaveBeenCalledTimes(2);
  });
});
