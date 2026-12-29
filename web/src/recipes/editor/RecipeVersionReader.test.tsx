import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recipe, RecipeVersion, RecipeVersionSummary } from './api';

const api = vi.hoisted(() => ({
  getRecipe: vi.fn(),
  listRecipeVersions: vi.fn(),
  getRecipeVersion: vi.fn(),
}));

vi.mock('./api', () => api);

import { RecipeVersionReader, type RecipeVersionReaderLabels } from './RecipeVersionReader';

const labels: RecipeVersionReaderLabels = {
  loading: 'Loading recipe.',
  loadingVersion: 'Loading version.',
  loadError: 'Recipe could not be loaded.',
  staleWorkspace: 'Changing workspace.',
  cancelled: 'Loading cancelled.',
  empty: 'No versions.',
  retry: 'Retry',
  cancel: 'Cancel',
  versionSelect: 'Version',
  versionOption: (version) => `Version ${version.number} (${version.status})`,
  versionTitle: (number) => `Version ${number}`,
  statusLabel: (status) => (status === 'approved' ? 'Published' : 'Draft'),
  recipeKind: 'Kind',
  recipeKindLabel: (kind) => (kind === 'all_grain' ? 'All grain' : `Unknown kind: ${kind}`),
  batchVolume: 'Batch volume (L)',
  boilTime: 'Boil time (min)',
  efficiency: 'Efficiency (%)',
  changeNote: 'Change note',
  summary: 'Server summary',
  originalGravity: 'Original gravity',
  finalGravity: 'Final gravity',
  bitterness: 'Bitterness (IBU)',
  color: 'Color (SRM)',
  alcohol: 'Alcohol (%)',
  ingredients: 'Ingredients',
  fermentables: 'Fermentables',
  hops: 'Hops',
  yeasts: 'Yeasts',
  miscs: 'Miscs',
  waterAdditions: 'Water additions',
  amountKg: 'Amount (kg)',
  amount: 'Amount',
  usage: 'Usage',
  ingredientUsageLabel: (usage) =>
    usage === 'mash' ? 'Mash' : usage === 'boil' ? 'Boil' : `Unknown usage: ${usage}`,
  yieldPercent: 'Yield (%)',
  colorSrm: 'Color (SRM)',
  alphaPercent: 'Alpha (%)',
  timeMinutes: 'Time (min)',
  packs: 'Packs',
  liquidAmount: 'Amount (L)',
  waterAgent: 'Agent',
  stage: 'Stage',
  waterStageLabel: (stage) => (stage === 'mash' ? 'Mash' : `Unknown stage: ${stage}`),
  unnamedIngredient: 'Unnamed ingredient',
  noIngredients: 'No ingredients.',
  formatNumber: (value) => String(value),
  colorChip: (srm, ebc) => (ebc == null ? `SRM ${srm}` : `SRM ${srm} · EBC ${ebc}`),
  scaleChip: (volumeL) => (volumeL == null ? 'Scale' : `Scale ${volumeL} L`),
  stockBadge: (amount) => `In stock: ${amount}`,
  share: 'Share',
  formatShare: (sharePct) => `${sharePct.toFixed(1)}%`,
};

const recipe: Recipe = {
  id: 'recipe-1',
  name: 'House IPA',
  folder_id: null,
  is_locked: false,
  notes: 'Server note',
  approved_version_id: 'version-1',
  draft_version_id: 'version-2',
  kind: 'all_grain',
  tag_ids: [],
  is_favorite: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  deleted_at: null,
  version: 1,
};

const versions: RecipeVersionSummary[] = [
  {
    id: 'version-2',
    recipe_id: recipe.id,
    number: 2,
    status: 'draft',
    kind: 'all_grain',
    batch_volume_l: 20,
    change_note: 'New version',
    approved_at: null,
    created_at: '2026-01-02T00:00:00Z',
    version: 1,
  },
  {
    id: 'version-1',
    recipe_id: recipe.id,
    number: 1,
    status: 'approved',
    kind: 'all_grain',
    batch_volume_l: 20,
    change_note: null,
    approved_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z',
    version: 2,
  },
];

const calcSummary = {
  og_sg: 1.052,
  fg_sg: 1.012,
  abv_pct: 5.2,
  ibu: 38,
  color_srm: 7,
};

function version(overrides: Partial<RecipeVersion> = {}): RecipeVersion {
  return {
    id: 'version-2',
    recipe_id: recipe.id,
    number: 2,
    status: 'draft',
    kind: 'all_grain',
    batch_volume_l: 20,
    boil_time_min: 60,
    efficiency_pct: 72,
    change_note: 'New version',
    approved_at: null,
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    version: 1,
    fermentables: [
      {
        id: 'line-1',
        ingredient_id: 'ingredient-1',
        name: 'Pale Ale malt',
        amount_kg: 4.5,
        yield_pct: 80,
        color_srm: 3,
        usage: 'mash',
      },
    ],
    hops: [],
    yeasts: [],
    miscs: [],
    water_additions: [],
    calc_summary: calcSummary,
    ...overrides,
  };
}

beforeEach(() => {
  api.getRecipe.mockReset();
  api.listRecipeVersions.mockReset();
  api.getRecipeVersion.mockReset();
  api.getRecipe.mockResolvedValue(recipe);
  api.listRecipeVersions.mockResolvedValue({ items: versions, next_cursor: null });
  api.getRecipeVersion.mockResolvedValue(version());
});

afterEach(() => cleanup());

describe('RecipeVersionReader', () => {
  it('shows loading and can cancel the request', async () => {
    api.getRecipe.mockImplementation(
      (_workspaceId: string, _recipeId: string, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
        }),
    );
    api.listRecipeVersions.mockReturnValue(new Promise(() => {}));
    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    expect(screen.getByRole('status')).toHaveTextContent(labels.loading);
    fireEvent.click(screen.getByRole('button', { name: labels.cancel }));
    expect(screen.getByRole('status')).toHaveTextContent(labels.cancelled);
    expect((api.getRecipe.mock.calls[0]?.[2] as AbortSignal).aborted).toBe(true);
  });

  it('shows an empty state when the server returns no versions', async () => {
    api.listRecipeVersions.mockResolvedValue({ items: [], next_cursor: null });
    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
    expect(api.getRecipeVersion).not.toHaveBeenCalled();
  });

  it('shows recipe data and server calculation and ingredient values', async () => {
    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    expect(await screen.findByText(recipe.name)).toBeInTheDocument();
    // The table rows mount after the ready header. Wait for the cell text.
    expect(await screen.findByText('Pale Ale malt')).toBeInTheDocument();
    expect(screen.getByText('1.052')).toBeInTheDocument();
    expect(screen.getByText('38')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(api.getRecipeVersion).toHaveBeenCalledWith('ws-1', 'version-2', expect.any(AbortSignal));
  });

  it('asks for gravity precision for OG and one decimal for IBU', async () => {
    const formatNumber = vi.fn(labels.formatNumber);
    render(
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={{ ...labels, formatNumber }}
      />,
    );

    expect(await screen.findByText(recipe.name)).toBeInTheDocument();
    await waitFor(() => expect(formatNumber).toHaveBeenCalledWith(38, 'tenth'));
    expect(formatNumber).toHaveBeenCalledWith(1.052, 'gravity');
  });

  it('localizes enum values and uses safe fallbacks', async () => {
    api.getRecipeVersion.mockResolvedValue(
      version({
        kind: 'all_grain',
        fermentables: [
          {
            id: 'line-1',
            ingredient_id: 'ingredient-1',
            name: 'Pale Ale malt',
            amount_kg: 4.5,
            yield_pct: 80,
            color_srm: 3,
            usage: 'unknown_usage',
          },
        ],
        miscs: [
          {
            id: 'misc-1',
            ingredient_id: 'misc-ingredient',
            name: 'Irish moss',
            amount: 0.01,
            is_liquid: false,
            time_min: 15,
            usage: 'boil',
          },
        ],
        water_additions: [
          {
            id: 'water-1',
            agent: 'gypsum',
            amount_kg: 0.1,
            stage: 'unknown_stage',
          },
        ],
      }),
    );

    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    expect(await screen.findByText('All grain')).toBeInTheDocument();
    // The table rows mount after the ready header. Wait for the cell text.
    expect(await screen.findByText('Unknown usage: unknown_usage')).toBeInTheDocument();
    expect(await screen.findByText('Boil')).toBeInTheDocument();
    expect(await screen.findByText('Unknown stage: unknown_stage')).toBeInTheDocument();
  });

  it('places the details in the children and keeps both on a refresh', async () => {
    let finish!: (value: unknown) => void;
    api.getRecipeVersion.mockResolvedValueOnce(version()).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const screenWith = (refreshKey: number) => (
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={labels}
        refreshKey={refreshKey}
      >
        {(details) => (
          <div data-testid="around">
            <input aria-label="note" />
            {details}
          </div>
        )}
      </RecipeVersionReader>
    );
    const { rerender } = render(screenWith(0));
    // The content around the details is there before the version loads, and it keeps its state.
    fireEvent.change(screen.getByLabelText('note'), { target: { value: 'my text' } });
    const around = screen.getByTestId('around');
    expect(await within(around).findByText('Pale Ale malt')).toBeInTheDocument();
    expect(within(around).queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: recipe.name })).toBeInTheDocument();

    rerender(screenWith(1));
    await waitFor(() => expect(api.getRecipeVersion).toHaveBeenCalledTimes(2));
    expect(within(around).getByText('Pale Ale malt')).toBeInTheDocument();
    expect(screen.queryByText(labels.loadingVersion)).not.toBeInTheDocument();
    finish(version({ change_note: 'New note' }));
    expect(await within(around).findByText('New note')).toBeInTheDocument();
    expect(screen.getByLabelText('note')).toHaveValue('my text');
  });

  it('selects another server version and reports the selection', async () => {
    const onVersionSelect = vi.fn();
    api.getRecipeVersion.mockResolvedValueOnce(version()).mockResolvedValueOnce(
      version({
        id: 'version-1',
        number: 1,
        status: 'approved',
        approved_at: '2026-01-01T00:00:00Z',
      }),
    );
    render(
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={labels}
        onVersionSelect={onVersionSelect}
      />,
    );
    await screen.findByLabelText(labels.versionSelect);

    fireEvent.change(screen.getByLabelText(labels.versionSelect), {
      target: { value: 'version-1' },
    });

    await waitFor(() =>
      expect(api.getRecipeVersion).toHaveBeenLastCalledWith(
        'ws-1',
        'version-1',
        expect.any(AbortSignal),
      ),
    );
    expect(onVersionSelect).toHaveBeenCalledWith(versions[1]);
    expect(await screen.findByText('Published')).toBeInTheDocument();
  });

  it('shows the colour chip with the server SRM number', async () => {
    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    expect(await screen.findByText('SRM 7')).toHaveAttribute('data-chip', 'colour');
  });

  it('shows EBC only when the server sends it', async () => {
    api.getRecipeVersion.mockResolvedValue(
      version({
        calc_summary: { ...calcSummary, color_ebc: 14 },
      }),
    );
    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    expect(await screen.findByText('SRM 7 · EBC 14')).toBeInTheDocument();
  });

  it('hides the colour chip when the server sends no colour', async () => {
    api.getRecipeVersion.mockResolvedValue(
      version({
        calc_summary: { ...calcSummary, color_srm: undefined },
      }),
    );
    const { container } = render(
      <RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />,
    );

    await screen.findByText(recipe.name);
    expect(container.querySelector('[data-chip="colour"]')).toBeNull();
  });

  it('shows the open version and the scale chip, and the scale chip opens scaling', async () => {
    const onScale = vi.fn();
    const { container } = render(
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={labels}
        onScale={onScale}
      />,
    );

    await screen.findByText(recipe.name);
    expect(container.querySelector('[data-chip="version"]')).toHaveTextContent('Version 2');

    fireEvent.click(screen.getByRole('button', { name: 'Scale 20 L' }));
    expect(onScale).toHaveBeenCalledTimes(1);
  });

  it('shows a plain scale chip when the screen gives no scaling sheet', async () => {
    const { container } = render(
      <RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />,
    );

    await screen.findByText(recipe.name);
    expect(container.querySelector('[data-chip="scale"]')).toHaveTextContent('Scale 20 L');
    expect(screen.queryByRole('button', { name: 'Scale 20 L' })).not.toBeInTheDocument();
  });

  it('shows a stock badge when the stock module has the ingredient', async () => {
    render(
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={labels}
        stock={{ quantityByIngredientId: { 'ingredient-1': 12.5 } }}
      />,
    );

    expect(await screen.findByText('In stock: 12.5')).toBeInTheDocument();
  });

  it('hides the stock badge when the stock module is off', async () => {
    render(<RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />);

    await screen.findByText('Pale Ale malt');
    expect(screen.queryByText(/In stock/)).not.toBeInTheDocument();
  });

  it('hides the stock badge when the stock data has no entry for the ingredient', async () => {
    render(
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={labels}
        stock={{ quantityByIngredientId: { 'ingredient-9': 12.5 } }}
      />,
    );

    await screen.findByText('Pale Ale malt');
    expect(screen.queryByText(/In stock/)).not.toBeInTheDocument();
  });

  it('shows the server share of each fermentable with a fill', async () => {
    api.getRecipeVersion.mockResolvedValue(
      version({
        calc_summary: {
          ...calcSummary,
          fermentable_shares: [{ line_id: 'line-1', share_pct: 85.7 }],
        },
      }),
    );
    const view = render(
      <RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />,
    );

    expect(await screen.findByText('85.7%')).toBeInTheDocument();
    expect(screen.getByText('Share')).toBeInTheDocument();
    const fill = view.container.querySelector('.recipe-version-reader__share span');
    expect(fill).toHaveStyle({ inlineSize: '85.7%' });
  });

  it('shows no share and no fill for a stored summary without shares', async () => {
    const view = render(
      <RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />,
    );

    expect(await screen.findByText('Pale Ale malt')).toBeInTheDocument();
    expect(screen.queryByText('Share')).not.toBeInTheDocument();
    expect(view.container.querySelector('.recipe-version-reader__share')).toBeNull();
  });

  it('shows an error with a heading and retries', async () => {
    api.getRecipe.mockRejectedValueOnce(new Error('failed'));
    api.getRecipe.mockResolvedValue(recipe);
    render(
      <RecipeVersionReader
        workspaceId="ws-1"
        recipeId="recipe-1"
        labels={{ ...labels, title: 'Recipe' }}
      />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(labels.loadError);
    expect(screen.getByRole('heading', { level: 1, name: 'Recipe' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));
    expect(await screen.findByText(recipe.name)).toBeInTheDocument();
    expect(api.getRecipe).toHaveBeenCalledTimes(2);
  });

  it('aborts an active version request when it unmounts', async () => {
    api.getRecipeVersion.mockImplementation(
      (_workspaceId: string, _versionId: string, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
        }),
    );
    const view = render(
      <RecipeVersionReader workspaceId="ws-1" recipeId="recipe-1" labels={labels} />,
    );

    await waitFor(() => expect(api.getRecipeVersion).toHaveBeenCalled());
    const signal = api.getRecipeVersion.mock.calls[0]?.[2] as AbortSignal;
    view.unmount();

    expect(signal.aborted).toBe(true);
  });

  it('does not display a previous workspace response after the workspace changes', async () => {
    let resolveOld: ((value: Recipe) => void) | undefined;
    api.getRecipe.mockImplementationOnce(
      () =>
        new Promise<Recipe>((resolve) => {
          resolveOld = resolve;
        }),
    );
    api.getRecipe.mockResolvedValueOnce({
      ...recipe,
      id: 'recipe-new',
      name: 'New workspace recipe',
    });
    api.listRecipeVersions.mockResolvedValueOnce({ items: versions, next_cursor: null });
    api.listRecipeVersions.mockResolvedValueOnce({ items: versions, next_cursor: null });
    api.getRecipeVersion.mockResolvedValue(version());
    const view = render(
      <RecipeVersionReader workspaceId="ws-old" recipeId="recipe-1" labels={labels} />,
    );

    view.rerender(<RecipeVersionReader workspaceId="ws-new" recipeId="recipe-1" labels={labels} />);
    expect(screen.getByText(labels.staleWorkspace)).toBeInTheDocument();
    resolveOld?.(recipe);
    expect(screen.queryByText(recipe.name)).not.toBeInTheDocument();

    expect(await screen.findByText('New workspace recipe')).toBeInTheDocument();
    expect(screen.queryByText(recipe.name)).not.toBeInTheDocument();
  });
});
