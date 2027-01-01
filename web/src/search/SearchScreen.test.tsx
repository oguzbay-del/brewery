import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { SearchHit, SearchResults } from './api';
import { searchText } from './text';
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
  categories: {
    ...searchText('en').categories,
    stock: 'Stock',
  },
  ingredientKinds: { hop: 'Hops' },
  initial: 'Enter a query',
  loading: 'Loading',
  empty: 'No results',
  results: 'Results',
  forbidden: 'Search access denied',
  error: 'Search failed',
  retry: 'Retry',
  queryTooLong: 'Query is too long',
};

const ids = [
  '0192f1c0-7a3b-7000-8000-000000000001',
  '0192f1c0-7a3b-7000-8000-000000000002',
  '0192f1c0-7a3b-7000-8000-000000000003',
  '0192f1c0-7a3b-7000-8000-000000000004',
];

const hit = (type: SearchHit['type'], index: number): SearchHit => ({
  type,
  id: ids[index]!,
  title: `item ${index + 1}`,
  subtitle: `subtitle ${index + 1}`,
  rank: 1,
});

function deferred() {
  let resolve!: (value: SearchResults) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<SearchResults>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function finishDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
}

function apiError(status: number, code: string) {
  return new ApiError(status, { code, status } as never);
}

beforeEach(() => {
  api.searchWorkspace.mockReset();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('SearchScreen', () => {
  it('shows the server order and supports keyboard selection with visible focus', async () => {
    // Types are interleaved on purpose: the web app must not reorder them.
    const items = [hit('stock', 3), hit('recipe', 0), hit('batch', 1), hit('ingredient', 2)];
    api.searchWorkspace.mockResolvedValue({ items });
    const onSelect = vi.fn();
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={onSelect} />);

    const input = screen.getByRole('searchbox', { name: 'Query' });
    fireEvent.change(input, { target: { value: '  citra  ' } });
    expect(api.searchWorkspace).not.toHaveBeenCalled();
    await finishDebounce();

    expect(api.searchWorkspace).toHaveBeenCalledWith('ws', 'citra', 'all', expect.any(AbortSignal));

    // The rendered list is the server order.
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'item 4 subtitle 4',
      'item 1 subtitle 1',
      'item 2 subtitle 2',
      'item 3 subtitle 3',
    ]);

    input.focus();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const first = screen.getByRole('button', { name: 'item 4 subtitle 4' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    const second = screen.getByRole('button', { name: 'item 1 subtitle 1' });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: 'ArrowUp' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowUp' });
    expect(input).toHaveFocus();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    fireEvent.keyDown(second, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(items[1]);
    fireEvent.keyDown(second, { key: 'Escape' });
    expect(input).toHaveFocus();
  });

  it('shows the kind of an ingredient with its label', async () => {
    api.searchWorkspace.mockResolvedValue({
      items: [
        {
          id: '0192f1c0-7a3b-7000-8000-000000000005',
          type: 'ingredient',
          title: 'Citra',
          subtitle: 'hop',
          rank: 1,
        },
        {
          id: '0192f1c0-7a3b-7000-8000-000000000006',
          type: 'batch',
          title: 'Ale',
          subtitle: 'hop',
          rank: 0.5,
        },
      ],
    });
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Query' }), {
      target: { value: 'citra' },
    });
    await finishDebounce();
    expect(screen.getByRole('button', { name: 'Citra Hops' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ale hop' })).toBeInTheDocument();
  });

  it('sends category changes and shows the empty state', async () => {
    api.searchWorkspace.mockResolvedValue({ items: [] });
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Query' }), {
      target: { value: 'ale' },
    });
    await finishDebounce();
    expect(screen.getByText('No results')).toBeInTheDocument();

    for (const type of ['recipe', 'batch', 'ingredient', 'stock']) {
      fireEvent.change(screen.getByLabelText('Category'), { target: { value: type } });
      await finishDebounce();
      expect(api.searchWorkspace).toHaveBeenLastCalledWith(
        'ws',
        'ale',
        type,
        expect.any(AbortSignal),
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
    fireEvent.change(screen.getByRole('searchbox', { name: 'Query' }), {
      target: { value: 'ale' },
    });
    await finishDebounce();
    const firstSignal = api.searchWorkspace.mock.calls[0]![3] as AbortSignal;

    rerender(<SearchScreen workspaceId="b" labels={labels} onSelect={vi.fn()} />);
    expect(firstSignal.aborted).toBe(true);
    expect(screen.queryByText('item 1')).not.toBeInTheDocument();
    await finishDebounce();
    await act(async () => second.resolve({ items: [hit('batch', 1)] }));
    await act(async () => first.resolve({ items: [hit('recipe', 0)] }));
    expect(screen.getByText('item 2')).toBeInTheDocument();
    expect(screen.queryByText('item 1')).not.toBeInTheDocument();
  });

  it('does not reuse settled results when a query returns to an earlier value', async () => {
    const first = deferred();
    const second = deferred();
    const third = deferred();
    api.searchWorkspace
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    const onSelect = vi.fn();
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={onSelect} />);
    const input = screen.getByRole('searchbox', { name: 'Query' });

    fireEvent.change(input, { target: { value: 'ale' } });
    await finishDebounce();
    await act(async () => first.resolve({ items: [hit('recipe', 0)] }));
    expect(screen.getByText('item 1')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'stout' } });
    await finishDebounce();
    const secondSignal = api.searchWorkspace.mock.calls[1]![3] as AbortSignal;
    fireEvent.change(input, { target: { value: 'ale' } });
    expect(secondSignal.aborted).toBe(true);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'item 1 subtitle 1' })).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(onSelect).not.toHaveBeenCalled();
    await finishDebounce();
    await act(async () => second.resolve({ items: [hit('batch', 1)] }));
    expect(screen.queryByText('item 2')).not.toBeInTheDocument();
    await act(async () => third.reject(apiError(403, 'forbidden')));
    expect(screen.getByText('Search access denied')).toBeInTheDocument();
    expect(screen.queryByText('item 1')).not.toBeInTheDocument();
  });

  it('does not reuse settled results when the workspace returns to an earlier value', async () => {
    const first = deferred();
    const second = deferred();
    const third = deferred();
    api.searchWorkspace
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    const onSelect = vi.fn();
    const { rerender } = render(
      <SearchScreen workspaceId="a" labels={labels} onSelect={onSelect} />,
    );
    const input = screen.getByRole('searchbox', { name: 'Query' });
    fireEvent.change(input, { target: { value: 'ale' } });
    await finishDebounce();
    await act(async () => first.resolve({ items: [hit('recipe', 0)] }));
    expect(screen.getByText('item 1')).toBeInTheDocument();
    rerender(<SearchScreen workspaceId="b" labels={labels} onSelect={onSelect} />);
    await finishDebounce();
    const secondSignal = api.searchWorkspace.mock.calls[1]![3] as AbortSignal;
    rerender(<SearchScreen workspaceId="a" labels={labels} onSelect={onSelect} />);
    expect(secondSignal.aborted).toBe(true);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'item 1 subtitle 1' })).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(onSelect).not.toHaveBeenCalled();
    await finishDebounce();
    await act(async () => second.resolve({ items: [hit('batch', 1)] }));
    expect(screen.queryByText('item 2')).not.toBeInTheDocument();
    await act(async () => third.reject(apiError(403, 'forbidden')));
    expect(screen.getByText('Search access denied')).toBeInTheDocument();
    expect(screen.queryByText('item 1')).not.toBeInTheDocument();
  });

  it('does not reuse settled results after clearing and re-entering the query', async () => {
    const pending = deferred();
    api.searchWorkspace.mockResolvedValueOnce({ items: [hit('recipe', 0)] });
    api.searchWorkspace.mockReturnValueOnce(pending.promise);
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    const input = screen.getByRole('searchbox', { name: 'Query' });
    fireEvent.change(input, { target: { value: 'ale' } });
    await finishDebounce();
    expect(screen.getByText('item 1')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: 'ale' } });
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByText('item 1')).not.toBeInTheDocument();
    await finishDebounce();
    await act(async () => pending.reject(apiError(403, 'forbidden')));
    expect(screen.getByText('Search access denied')).toBeInTheDocument();
  });

  it('cancels stale queries during the debounce and after the request starts', async () => {
    const first = deferred();
    const second = deferred();
    api.searchWorkspace.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    const input = screen.getByRole('searchbox', { name: 'Query' });

    fireEvent.change(input, { target: { value: 'old' } });
    fireEvent.change(input, { target: { value: 'new' } });
    await finishDebounce();
    expect(api.searchWorkspace).toHaveBeenCalledTimes(1);
    const secondSignal = api.searchWorkspace.mock.calls[0]![3] as AbortSignal;
    fireEvent.change(input, { target: { value: '' } });
    expect(secondSignal.aborted).toBe(true);

    fireEvent.change(input, { target: { value: 'old again' } });
    await finishDebounce();
    const activeSignal = api.searchWorkspace.mock.calls[1]![3] as AbortSignal;
    fireEvent.change(input, { target: { value: '' } });
    expect(activeSignal.aborted).toBe(true);
    await act(async () => first.resolve({ items: [hit('recipe', 0)] }));
    await act(async () => second.resolve({ items: [hit('batch', 1)] }));
    expect(screen.queryByText('item 1')).not.toBeInTheDocument();
    expect(screen.queryByText('item 2')).not.toBeInTheDocument();
  });

  it('retries general failures and returns focus to the query', async () => {
    api.searchWorkspace
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [] });
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Query' }), {
      target: { value: 'ale' },
    });
    await finishDebounce();
    expect(screen.getByText('Search failed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByRole('searchbox', { name: 'Query' })).toHaveFocus();
    await finishDebounce();
    expect(screen.getByText('No results')).toBeInTheDocument();
    expect(api.searchWorkspace).toHaveBeenCalledTimes(2);
  });

  it('shows 403 without exposing results or a retry action', async () => {
    api.searchWorkspace.mockRejectedValue(apiError(403, 'forbidden'));
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Query' }), {
      target: { value: 'ale' },
    });
    await finishDebounce();

    expect(screen.getByText('Search access denied')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('rejects queries over the server limit without a request', async () => {
    render(<SearchScreen workspaceId="ws" labels={labels} onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Query' }), {
      target: { value: 'x'.repeat(201) },
    });
    await finishDebounce();
    expect(screen.getByRole('alert')).toHaveTextContent('Query is too long');
    expect(api.searchWorkspace).not.toHaveBeenCalled();
  });
});
