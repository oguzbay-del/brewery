import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  permissions: ['recipe.edit'] as string[],
  access: 'on' as string,
}));

vi.mock('../../workspace/useWorkspace', () => ({
  useWorkspace: () => ({ status: 'ready', permissions: mocks.permissions }),
}));
vi.mock('../../modules/ModulesProvider', () => ({ useModuleAccess: () => mocks.access }));

import { RecipeActions } from './RecipeActions';

const recipe = {
  id: 'recipe-1',
  name: 'House pale ale',
  folder_id: null,
  tag_ids: [] as string[],
  is_favorite: false,
  version: 3,
};

interface Call {
  method: string;
  path: string;
  body: unknown;
  ifMatch: string | null;
}

let calls: Call[] = [];
let writeStatus = 200;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  calls = [];
  writeStatus = 200;
  mocks.permissions = ['recipe.edit'];
  mocks.access = 'on';
  window.location.hash = '#/recipes/recipe-1';
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init: RequestInit = {}) => {
      const path = input.split('?')[0]!;
      const method = init.method ?? 'GET';
      if (path.endsWith('/me/session')) return Promise.resolve(json({}));
      if (method === 'GET') {
        if (path.endsWith('/folders')) {
          return Promise.resolve(json({ items: [{ id: 'folder-1', name: 'Seasonal' }] }));
        }
        if (path.endsWith('/tags')) {
          return Promise.resolve(json({ items: [{ id: 'tag-1', name: 'Hoppy' }] }));
        }
        return Promise.resolve(json(recipe));
      }
      calls.push({
        method,
        path,
        body: init.body ? (JSON.parse(init.body as string) as unknown) : undefined,
        ifMatch: new Headers(init.headers).get('if-match'),
      });
      if (writeStatus !== 200) return Promise.resolve(json({ code: 'conflict' }, writeStatus));
      if (method === 'PATCH') return Promise.resolve(json({ ...recipe, version: 4 }));
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base = '/v1/workspaces/ws-1/recipes/recipe-1';

async function openMenu() {
  render(<RecipeActions workspaceId="ws-1" recipeId="recipe-1" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Manage recipe' }));
}

describe('RecipeActions', () => {
  it('renames with a merge patch and If-Match', async () => {
    await openMenu();
    fireEvent.change(screen.getByRole('textbox', { name: 'Recipe name' }), {
      target: { value: ' Summer ale ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() =>
      expect(calls).toEqual([
        { method: 'PATCH', path: base, body: { name: 'Summer ale' }, ifMatch: '"3"' },
      ]),
    );
  });

  it('moves the recipe to a folder', async () => {
    await openMenu();
    await screen.findByRole('option', { name: 'Seasonal' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Folder' }), {
      target: { value: 'folder-1' },
    });
    await waitFor(() =>
      expect(calls).toEqual([
        { method: 'PATCH', path: base, body: { folder_id: 'folder-1' }, ifMatch: '"3"' },
      ]),
    );
  });

  it('sets and removes a tag and the favorite mark', async () => {
    await openMenu();
    const tag = await screen.findByRole('checkbox', { name: 'Hoppy' });
    fireEvent.click(tag);
    await waitFor(() => expect(tag).toBeChecked());
    await waitFor(() => expect(tag).toBeEnabled());
    fireEvent.click(tag);
    await waitFor(() => expect(tag).not.toBeChecked());
    await waitFor(() => expect(tag).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from favorites' }));
    await screen.findByRole('button', { name: 'Add to favorites' });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      `PUT ${base}/tags/tag-1`,
      `DELETE ${base}/tags/tag-1`,
      `PUT ${base}/favorite`,
      `DELETE ${base}/favorite`,
    ]);
  });

  it('deletes only after the confirmation that names the recipe', async () => {
    await openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Delete recipe' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete “House pale ale”?' });
    expect(calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(window.location.hash).toBe('#/recipes'));
    expect(calls).toEqual([{ method: 'DELETE', path: base, body: undefined, ifMatch: '"3"' }]);
  });

  it.each([
    [403, 'You do not have the permission for this action.'],
    [409, 'The recipe is locked. It was not changed.'],
    [412, 'The recipe changed elsewhere. The current state is loaded; try again.'],
  ])('shows a short message for status %i', async (status, message) => {
    writeStatus = status;
    await openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('keeps only the favorite action without recipe.edit', async () => {
    mocks.permissions = ['recipe.view'];
    render(<RecipeActions workspaceId="ws-1" recipeId="recipe-1" />);
    await screen.findByRole('button', { name: 'Add to favorites' });
    expect(screen.queryByText('Manage recipe')).not.toBeInTheDocument();
  });
});
