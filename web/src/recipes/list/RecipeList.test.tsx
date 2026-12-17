import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RecipeList, { type RecipeListLabels } from './RecipeList';

vi.mock('./api', () => ({ listRecipes: vi.fn() }));
import { listRecipes } from './api';

const labels: RecipeListLabels = {
  title: 'Recipes',
  search: 'Search',
  folder: 'Folder',
  allFolders: 'All folders',
  tag: 'Tag',
  allTags: 'All tags',
  favorite: 'Favorites',
  kind: 'Kind',
  allKinds: 'All kinds',
  kinds: {
    extract: 'Extract',
    partial_mash: 'Partial mash',
    all_grain: 'All grain',
    cider: 'Cider',
    mead: 'Mead',
    wine: 'Wine',
    seltzer: 'Seltzer',
  },
  sort: 'Sort',
  sortAscending: 'Ascending',
  sortDescending: 'Descending',
  loading: 'Loading',
  empty: 'Empty',
  error: 'Error',
  retry: 'Retry',
  loadMore: 'More',
};
const turkishLabels: RecipeListLabels = {
  title: 'Tarifler',
  search: 'Ara',
  folder: 'Klasör',
  allFolders: 'Tüm klasörler',
  tag: 'Etiket',
  allTags: 'Tüm etiketler',
  favorite: 'Favoriler',
  kind: 'Tür',
  allKinds: 'Tüm türler',
  kinds: {
    extract: 'Ekstrakt',
    partial_mash: 'Kısmi mash',
    all_grain: 'Tam tahıl',
    cider: 'Elma şarabı',
    mead: 'Bal likörü',
    wine: 'Şarap',
    seltzer: 'Seltzer',
  },
  sort: 'Sırala',
  sortAscending: 'Artan',
  sortDescending: 'Azalan',
  loading: 'Yükleniyor',
  empty: 'Boş',
  error: 'Hata',
  retry: 'Tekrar dene',
  loadMore: 'Daha fazla',
};
const props = {
  workspaceId: 'ws1',
  labels,
  folders: [{ id: 'f1', label: 'Folder 1' }],
  tags: [{ id: 't1', label: 'Tag 1' }],
  onSelect: vi.fn(),
};
const recipe = (id: string, name: string) => ({
  id,
  name,
  created_at: '',
  updated_at: '',
  is_favorite: false,
  is_locked: false,
  tag_ids: [],
  version: 1,
});
const page = (items: ReturnType<typeof recipe>[], next_cursor: string | null = null) => ({
  items,
  next_cursor,
});
const pending = () => {
  let resolve!: (value: ReturnType<typeof page>) => void;
  const promise = new Promise<ReturnType<typeof page>>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

beforeEach(() => {
  vi.mocked(listRecipes).mockReset();
  props.onSelect.mockReset();
});
afterEach(() => cleanup());

it('shows loading, selects a recipe, and appends cursor pages', async () => {
  const first = pending();
  vi.mocked(listRecipes)
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(page([recipe('2', 'Second')]));
  render(<RecipeList {...props} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  await act(async () => first.resolve(page([recipe('1', 'First')], 'next')));
  fireEvent.click(screen.getByRole('button', { name: 'First' }));
  expect(props.onSelect).toHaveBeenCalledWith(recipe('1', 'First'));
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  expect(await screen.findByRole('button', { name: 'Second' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'First' })).toBeInTheDocument();
  expect(vi.mocked(listRecipes).mock.calls[1]?.[1]).toMatchObject({ cursor: 'next' });
  expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
});

it('keeps the first occurrence of recipe IDs across and within pages', async () => {
  vi.mocked(listRecipes)
    .mockResolvedValueOnce(page([recipe('1', 'First'), recipe('1', 'Duplicate')], 'next'))
    .mockResolvedValueOnce(
      page([recipe('1', 'Changed'), recipe('2', 'Second'), recipe('2', 'Duplicate second')]),
    );
  render(<RecipeList {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'More' }));
  await screen.findByRole('button', { name: 'Second' });
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'First' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Changed' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Duplicate second' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'First' }));
  expect(props.onSelect).toHaveBeenCalledWith(recipe('1', 'First'));
});

it('stops pagination when the next cursor does not advance', async () => {
  vi.mocked(listRecipes)
    .mockResolvedValueOnce(page([recipe('1', 'First')], 'next'))
    .mockResolvedValueOnce(page([recipe('2', 'Second')], 'next'));
  render(<RecipeList {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'More' }));
  await screen.findByRole('button', { name: 'Second' });
  expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  expect(listRecipes).toHaveBeenCalledTimes(2);
});

it('stops cursor cycles and resets cursor history when filters change', async () => {
  vi.mocked(listRecipes)
    .mockResolvedValueOnce(page([recipe('1', 'First')], 'a'))
    .mockResolvedValueOnce(page([recipe('2', 'Second')], 'b'))
    .mockResolvedValueOnce(page([recipe('3', 'Third')], 'a'))
    .mockResolvedValueOnce(page([recipe('4', 'Filtered')], 'a'))
    .mockResolvedValueOnce(page([recipe('5', 'More filtered')], 'b'));
  render(<RecipeList {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'More' }));
  await screen.findByRole('button', { name: 'Second' });
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  await screen.findByRole('button', { name: 'Third' });
  expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'filtered' } });
  await screen.findByRole('button', { name: 'Filtered' });
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  await screen.findByRole('button', { name: 'More filtered' });
  expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument();
});

it('sends search and each supported filter and resets the cursor', async () => {
  vi.mocked(listRecipes).mockResolvedValue(page([], 'next'));
  render(<RecipeList {...props} />);
  await screen.findByRole('button', { name: 'More' });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
    target: { value: 'ale' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Folder' }), {
    target: { value: 'f1' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Tag' }), {
    target: { value: 't1' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Kind' }), {
    target: { value: 'mead' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), {
    target: { value: '-name' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Favorites' }));
  await waitFor(() =>
    expect(vi.mocked(listRecipes).mock.calls.at(-1)?.[1]).toEqual({
      q: 'ale',
      folder_id: 'f1',
      tag_id: 't1',
      favorite: true,
      kind: 'mead',
      sort: '-name',
    }),
  );
});

it('renders folder and tag options and sends them with the search text', async () => {
  vi.mocked(listRecipes).mockResolvedValue(page([]));
  render(<RecipeList {...props} />);

  expect(await screen.findByText('Empty')).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Folder 1' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Tag 1' })).toBeInTheDocument();

  fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
    target: { value: 'ipa' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Folder' }), {
    target: { value: 'f1' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Tag' }), {
    target: { value: 't1' },
  });

  await waitFor(() =>
    expect(vi.mocked(listRecipes).mock.calls.at(-1)?.[1]).toMatchObject({
      q: 'ipa',
      folder_id: 'f1',
      tag_id: 't1',
    }),
  );
});

it.each([
  ['EN', labels],
  ['TR', turkishLabels],
] as const)('exposes localized filter names in %s', async (_language, localizedLabels) => {
  vi.mocked(listRecipes).mockResolvedValue(page([]));
  render(<RecipeList {...props} labels={localizedLabels} />);

  expect(screen.getByRole('searchbox', { name: localizedLabels.search })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: localizedLabels.folder })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: localizedLabels.tag })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: localizedLabels.kind })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: localizedLabels.sort })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: localizedLabels.favorite })).toBeInTheDocument();
  expect(await screen.findByText(localizedLabels.empty)).toBeInTheDocument();
});

it('announces when a cursor page is loading', async () => {
  const next = pending();
  vi.mocked(listRecipes)
    .mockResolvedValueOnce(page([recipe('1', 'First')], 'next'))
    .mockReturnValueOnce(next.promise);
  render(<RecipeList {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'More' }));
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();

  await act(async () => next.resolve(page([recipe('2', 'Second')])));
  expect(await screen.findByRole('button', { name: 'Second' })).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('retries first-page and later-page errors without losing items', async () => {
  vi.mocked(listRecipes)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(page([recipe('1', 'First')], 'next'))
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(page([recipe('2', 'Second')]));
  render(<RecipeList {...props} />);
  await screen.findByText('Error');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByRole('button', { name: 'First' });
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: 'First' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByRole('button', { name: 'Second' });
});

it('shows an empty state', async () => {
  vi.mocked(listRecipes).mockResolvedValue(page([]));
  render(<RecipeList {...props} />);
  expect(await screen.findByText('Empty')).toBeInTheDocument();
});

it('keeps retry available after a permission-denied response', async () => {
  const denied = Object.assign(new Error('Forbidden'), { status: 403 });
  vi.mocked(listRecipes)
    .mockRejectedValueOnce(denied)
    .mockResolvedValueOnce(page([recipe('allowed', 'Allowed')]));
  render(<RecipeList {...props} />);

  expect(await screen.findByText('Error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('button', { name: 'Allowed' })).toBeInTheDocument();
  expect(screen.queryByText('Error')).not.toBeInTheDocument();
});

it('preserves long recipe names as accessible selection labels', async () => {
  const longName =
    'Copper Ridge farmhouse ale with toasted malt, orange peel, and a long conditioning finish';
  const longRecipe = recipe('long', longName);
  vi.mocked(listRecipes).mockResolvedValueOnce(page([longRecipe]));
  render(<RecipeList {...props} />);

  const button = await screen.findByRole('button', { name: longName });
  expect(button).toHaveTextContent(longName);
  fireEvent.click(button);
  expect(props.onSelect).toHaveBeenCalledWith(longRecipe);
});

it('keeps native keyboard selection usable through filter and workspace refreshes', async () => {
  vi.mocked(listRecipes)
    .mockResolvedValueOnce(page([recipe('1', 'First')]))
    .mockResolvedValueOnce(page([recipe('2', 'Filtered')]))
    .mockResolvedValueOnce(page([recipe('3', 'Workspace recipe')]));
  const view = render(<RecipeList {...props} />);
  const first = await screen.findByRole('button', { name: 'First' });
  first.focus();
  expect(first).toHaveFocus();
  fireEvent.click(first);

  fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
    target: { value: 'filtered' },
  });
  const filtered = await screen.findByRole('button', { name: 'Filtered' });
  filtered.focus();
  expect(filtered).toHaveFocus();
  fireEvent.click(filtered);

  view.rerender(<RecipeList {...props} workspaceId="ws2" />);
  const workspaceRecipe = await screen.findByRole('button', { name: 'Workspace recipe' });
  workspaceRecipe.focus();
  expect(workspaceRecipe).toHaveFocus();
  fireEvent.click(workspaceRecipe);

  expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
  expect(props.onSelect.mock.calls).toEqual([
    [recipe('1', 'First')],
    [recipe('2', 'Filtered')],
    [recipe('3', 'Workspace recipe')],
  ]);
});

it('keeps all controls and long selection names available in a narrow layout', async () => {
  const longName =
    'A very long recipe name that must remain an accessible selection target at narrow widths';
  vi.mocked(listRecipes).mockResolvedValueOnce(page([recipe('narrow', longName)]));
  render(<RecipeList {...props} labels={turkishLabels} />);

  expect(screen.getAllByRole('combobox')).toHaveLength(4);
  expect(screen.getByRole('checkbox', { name: turkishLabels.favorite })).toBeInTheDocument();
  const selection = await screen.findByRole('button', { name: longName });
  expect(selection.closest('li')).toBeInTheDocument();
  fireEvent.click(selection);
  expect(props.onSelect).toHaveBeenCalledWith(recipe('narrow', longName));
});

it('aborts and ignores stale filter and workspace responses', async () => {
  const old = pending();
  const filtered = pending();
  const replacement = pending();
  vi.mocked(listRecipes)
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(filtered.promise)
    .mockReturnValueOnce(replacement.promise);
  const view = render(<RecipeList {...props} />);
  const oldSignal = vi.mocked(listRecipes).mock.calls[0]?.[2];
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'new' } });
  expect(oldSignal?.aborted).toBe(true);
  const filteredSignal = vi.mocked(listRecipes).mock.calls[1]?.[2];
  view.rerender(<RecipeList {...props} workspaceId="ws2" />);
  expect(filteredSignal?.aborted).toBe(true);
  await act(async () => {
    replacement.resolve(page([recipe('3', 'Current')]));
    old.resolve(page([recipe('1', 'Old')]));
    filtered.resolve(page([recipe('2', 'Filtered')]));
  });
  expect(screen.getByRole('button', { name: 'Current' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Old' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Filtered' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Search')).toHaveValue('');
});

it('discards an old cursor page after the filters change', async () => {
  const oldPage = pending();
  vi.mocked(listRecipes)
    .mockResolvedValueOnce(page([recipe('1', 'First')], 'next'))
    .mockReturnValueOnce(oldPage.promise)
    .mockResolvedValueOnce(page([recipe('3', 'Current')]));
  render(<RecipeList {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'More' }));
  const signal = vi.mocked(listRecipes).mock.calls[1]?.[2];
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'new' } });
  expect(signal?.aborted).toBe(true);
  await screen.findByRole('button', { name: 'Current' });
  await act(async () => oldPage.resolve(page([recipe('2', 'Stale')])));
  expect(screen.queryByRole('button', { name: 'Stale' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'First' })).not.toBeInTheDocument();
});
