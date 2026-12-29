import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  NEW_ALTERNATIVE_RECIPE_HASH,
  NEW_RECIPE_HASH,
  SEARCH_HASH,
  STYLE_GUIDE_COMPARE_HASH,
} from '../shell/screenLinks';
import { PrimaryActionProvider } from '../shell/PrimaryAction';
import RecipesRoute from './RecipesRoute';

const api = vi.hoisted(() => ({
  listRecipes: vi.fn(),
  listFolders: vi.fn(),
  listTags: vi.fn(),
}));

const workspace = vi.hoisted((): { state: unknown } => ({
  state: { status: 'ready', workspaceId: 'ws-1' },
}));

vi.mock('./list/api', () => api);
vi.mock('../i18n/useText', () => ({
  useText: (key: string) => key,
  useTranslate: () => (key: string) => key,
  useLocale: () => 'en',
}));
vi.mock('../workspace/useWorkspace', () => ({
  useWorkspace: () => workspace.state,
  useWorkspaceActions: () => ({}),
}));

beforeEach(() => {
  api.listRecipes.mockReset();
  api.listFolders.mockReset();
  api.listTags.mockReset();
  api.listFolders.mockResolvedValue({ items: [{ id: 'folder-1', name: 'Farmhouse' }] });
  api.listTags.mockResolvedValue({ items: [{ id: 'tag-1', name: 'Summer' }] });
  workspace.state = { status: 'ready', workspaceId: 'ws-1' };
  window.history.replaceState(null, '', '/');
});

afterEach(cleanup);

it('shows the heading and a loading state, then the recipes with the route links', async () => {
  let resolveRecipes!: (page: unknown) => void;
  api.listRecipes.mockReturnValue(
    new Promise((resolve) => {
      resolveRecipes = resolve;
    }),
  );
  render(<RecipesRoute />);

  expect(screen.getByRole('heading', { name: 'ui.nav.recipes' })).toBeInTheDocument();
  expect(screen.getByText('ui.recipe_list.loading')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'ui.recipe_wizard.title' })).toHaveAttribute(
    'href',
    NEW_RECIPE_HASH,
  );
  expect(screen.getByRole('link', { name: 'ui.alternative_recipe.title' })).toHaveAttribute(
    'href',
    NEW_ALTERNATIVE_RECIPE_HASH,
  );
  expect(screen.getByRole('link', { name: 'ui.search.title' })).toHaveAttribute(
    'href',
    SEARCH_HASH,
  );
  expect(screen.getByRole('link', { name: 'ui.style_comparison.title' })).toHaveAttribute(
    'href',
    STYLE_GUIDE_COMPARE_HASH,
  );

  resolveRecipes({
    items: [
      { id: 'recipe-1', name: 'Saison' },
      { id: 'recipe-2', name: 'Stout' },
    ],
    next_cursor: null,
  });

  expect(await screen.findByRole('button', { name: 'Saison' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Stout' })).toBeInTheDocument();
  expect(screen.queryByText('ui.recipe_list.loading')).not.toBeInTheDocument();
  expect(api.listRecipes).toHaveBeenCalledWith(
    'ws-1',
    {
      q: undefined,
      folder_id: undefined,
      tag_id: undefined,
      favorite: undefined,
      kind: undefined,
      sort: 'name',
    },
    expect.any(AbortSignal),
  );

  expect(screen.getByRole('searchbox', { name: 'ui.recipe_list.search' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'ui.recipe_list.favorite' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'ui.recipe_list.folder' })).toBeInTheDocument();
  expect(await screen.findByRole('option', { name: 'Farmhouse' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Summer' })).toBeInTheDocument();
});

it('gives "New recipe" to the top bar and keeps the other links on the page', async () => {
  api.listRecipes.mockResolvedValue({ items: [], next_cursor: null });
  const slot = document.createElement('div');
  document.body.append(slot);
  render(
    <PrimaryActionProvider slot={slot}>
      <main>
        <RecipesRoute />
      </main>
    </PrimaryActionProvider>,
  );
  await screen.findByText('ui.recipe_list.empty');

  const link = screen.getByRole('link', { name: 'ui.recipe_wizard.title' });
  expect(slot).toContainElement(link);
  expect(link).toHaveAttribute('data-variant', 'primary');
  const page = within(screen.getByRole('main'));
  expect(page.getAllByRole('link').map((item) => item.textContent)).toEqual([
    'ui.alternative_recipe.title',
    'ui.search.title',
    'ui.style_comparison.title',
  ]);
  slot.remove();
});

it('opens the selected recipe on the reader route', async () => {
  api.listRecipes.mockResolvedValue({ items: [{ id: 'recipe-1', name: 'Saison' }] });
  render(<RecipesRoute />);

  fireEvent.click(await screen.findByRole('button', { name: 'Saison' }));

  await waitFor(() => expect(window.location.hash).toBe('#/recipes/recipe-1'));
});

it('shows the empty list state', async () => {
  api.listRecipes.mockResolvedValue({ items: [], next_cursor: null });
  render(<RecipesRoute />);

  expect(await screen.findByText('ui.recipe_list.empty')).toBeInTheDocument();
});

it('shows the error state and loads the list again on retry', async () => {
  api.listRecipes.mockRejectedValueOnce(new Error('HTTP 500'));
  api.listRecipes.mockResolvedValue({ items: [{ id: 'recipe-1', name: 'Saison' }] });
  render(<RecipesRoute />);

  fireEvent.click(await screen.findByRole('button', { name: 'ui.recipe_list.retry' }));

  expect(await screen.findByRole('button', { name: 'Saison' })).toBeInTheDocument();
  expect(api.listRecipes).toHaveBeenCalledTimes(2);
});

it('waits for the workspace and shows its error instead of the list', () => {
  api.listRecipes.mockResolvedValue({ items: [] });
  workspace.state = { status: 'loading' };
  const { rerender } = render(<RecipesRoute />);

  expect(screen.getByRole('status')).toHaveTextContent('ui.modules.loading');
  expect(screen.queryByRole('heading', { name: 'ui.nav.recipes' })).not.toBeInTheDocument();

  workspace.state = { status: 'error', error: new Error('HTTP 500') };
  rerender(<RecipesRoute />);

  expect(screen.getByRole('alert')).toHaveTextContent('ui.connected_apps.error_title');
  expect(api.listRecipes).not.toHaveBeenCalled();
});
