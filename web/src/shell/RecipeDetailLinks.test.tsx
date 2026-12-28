import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

const api = vi.hoisted(() => ({ getRecipe: vi.fn(), listRecipeVersions: vi.fn() }));
vi.mock('../recipes/editor/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../recipes/editor/api')>()),
  ...api,
}));

import { compareTarget, defaultVersionId, RecipeDetailLinks } from './RecipeDetailLinks';
import { matchScreenRoute } from './screenRoutes';

function version(id: string, number: number) {
  return { id, number };
}

beforeEach(() => {
  api.getRecipe.mockResolvedValue({ id: 'r1', draft_version_id: 'v3', approved_version_id: 'v2' });
  api.listRecipeVersions.mockResolvedValue({
    items: [version('v3', 3), version('v2', 2), version('v1', 1)],
    next_cursor: null,
  });
});

afterEach(() => {
  cleanup();
  api.getRecipe.mockReset();
  api.listRecipeVersions.mockReset();
});

describe('RecipeDetailLinks', () => {
  it('links the recipe reader to the version screens of the open version', async () => {
    render(<RecipeDetailLinks workspaceId="w1" recipeId="r1" />);

    expect(screen.getByRole('link', { name: 'Start batch' })).toHaveAttribute(
      'href',
      '#/recipes/r1/start-batch',
    );
    expect(await screen.findByRole('link', { name: 'Scale' })).toHaveAttribute(
      'href',
      '#/recipes/v3/scale',
    );
    expect(screen.getByRole('link', { name: 'Water and mash pH' })).toHaveAttribute(
      'href',
      '#/recipes/v3/water',
    );
    expect(screen.getByRole('link', { name: 'How it was calculated' })).toHaveAttribute(
      'href',
      '#/recipes/v3/explanation',
    );
    expect(screen.getByRole('link', { name: 'Boil program' })).toHaveAttribute(
      'href',
      '#/recipes/v3/boil',
    );
    expect(screen.getByRole('link', { name: 'Mash' })).toHaveAttribute('href', '#/recipes/mash');
    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveAttribute('data-variant', 'secondary');
    }
    const compare = screen.getByRole('link', { name: 'Compare with version 2' });
    const match = matchScreenRoute(compare.getAttribute('href') ?? '');
    expect(match?.route.key).toBe('E18');
    expect(match?.params).toMatchObject({ versionId: 'v3', otherVersionId: 'v2' });
    expect(matchScreenRoute('#/recipes/v3/scale')?.route.key).toBe('E47');
    expect(matchScreenRoute('#/recipes/v3/explanation')?.route.key).toBe('E51');
    expect(matchScreenRoute('#/recipes/v3/water')?.route.key).toBe('E12');
  });

  it('follows the version that the user picks in the reader', async () => {
    const view = render(<RecipeDetailLinks workspaceId="w1" recipeId="r1" />);
    await screen.findByRole('link', { name: 'Scale' });

    view.rerender(<RecipeDetailLinks workspaceId="w1" recipeId="r1" selectedVersionId="v1" />);
    expect(screen.getByRole('link', { name: 'Scale' })).toHaveAttribute(
      'href',
      '#/recipes/v1/scale',
    );
    expect(screen.getByRole('link', { name: 'Compare with version 2' })).toBeInTheDocument();
  });

  it('shows no comparison for a recipe with one version', async () => {
    api.getRecipe.mockResolvedValue({
      id: 'r1',
      draft_version_id: null,
      approved_version_id: null,
    });
    api.listRecipeVersions.mockResolvedValue({ items: [version('v1', 1)], next_cursor: null });
    render(<RecipeDetailLinks workspaceId="w1" recipeId="r1" />);

    expect(await screen.findByRole('link', { name: 'Scale' })).toHaveAttribute(
      'href',
      '#/recipes/v1/scale',
    );
    expect(screen.queryByRole('link', { name: /Compare/ })).not.toBeInTheDocument();
  });

  it('keeps only the start batch link when the recipe does not load', async () => {
    api.getRecipe.mockRejectedValue(new Error('failed'));
    render(<RecipeDetailLinks workspaceId="w1" recipeId="r1" />);

    expect(screen.getByRole('link', { name: 'Start batch' })).toBeInTheDocument();
    await Promise.resolve();
    expect(screen.queryByRole('link', { name: 'Scale' })).not.toBeInTheDocument();
  });
});

describe('version choice', () => {
  const versions = [version('v3', 3), version('v2', 2), version('v1', 1)];

  it('opens the draft, then the approved version, then the first version', () => {
    expect(defaultVersionId({ draft_version_id: 'v3', approved_version_id: 'v2' }, versions)).toBe(
      'v3',
    );
    expect(defaultVersionId({ draft_version_id: null, approved_version_id: 'v2' }, versions)).toBe(
      'v2',
    );
    expect(
      defaultVersionId({ draft_version_id: 'gone', approved_version_id: null }, versions),
    ).toBe('v3');
  });

  it('compares with the nearest older version, else the nearest newer version', () => {
    expect(compareTarget(versions, 'v3')?.id).toBe('v2');
    expect(compareTarget(versions, 'v1')?.id).toBe('v2');
    expect(compareTarget([version('v1', 1)], 'v1')).toBeUndefined();
  });
});
