import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recipeDraftEditorLabels } from '../../i18n/productScreenLabels';
import { translate } from '../../i18n/catalog';
import type { Recipe, RecipeVersion } from '../../recipes/editor/api';
import { lineEditorText } from '../../recipes/draft/lines/text';
import { e02Text } from './text';

const mocks = vi.hoisted(() => ({
  workspace: {
    status: 'ready',
    workspaceId: 'ws-1',
    mode: 'home',
    permissions: ['recipe.edit'],
  } as Record<string, unknown>,
  access: 'on' as string,
  readerMounts: 0,
  adjustMounts: 0,
}));

vi.mock('../../workspace/useWorkspace', () => ({ useWorkspace: () => mocks.workspace }));
vi.mock('../../modules/ModulesProvider', () => ({ useModuleAccess: () => mocks.access }));
vi.mock('../../recipes/editor/api', () => ({ getRecipe: vi.fn() }));
vi.mock('../../shell/RecipeDetailLinks', () => ({ RecipeDetailLinks: () => null }));
vi.mock('../../recipes/list/RecipeActions', async () => {
  const React = await import('react');
  return {
    RecipeActions: (props: { onRenamed?: () => void }) =>
      React.createElement(
        'button',
        { type: 'button', onClick: () => props.onRenamed?.() },
        'recipe-renamed',
      ),
  };
});
vi.mock('../../recipes/draft/api', () => ({
  updateRecipeDraft: vi.fn(),
  calculateRecipeDraft: vi.fn(),
  createRecipe: vi.fn(),
  newIdempotencyKey: vi.fn(() => 'key-1'),
}));
vi.mock('../../recipes/draft/lines/api', () => ({ searchIngredients: vi.fn() }));
vi.mock('../../recipes/wizard/api', () => ({ listRecipeWizardOptions: vi.fn() }));
vi.mock('./api', () => ({
  getVersionWithEtag: vi.fn(),
  createDraft: vi.fn(),
  publishVersion: vi.fn(),
  submitForReview: vi.fn(),
}));
vi.mock('../../recipes/adjust/TargetAdjustPanel', async () => {
  const React = await import('react');
  return {
    TargetAdjustPanel: (props: {
      workspaceId: string;
      versionId: string;
      onSaved?: () => void;
    }) => {
      React.useEffect(() => {
        mocks.adjustMounts += 1;
      }, []);
      return React.createElement(
        'div',
        { 'data-testid': 'target-adjust' },
        `${props.workspaceId}/${props.versionId}`,
        React.createElement(
          'button',
          { type: 'button', onClick: () => props.onSaved?.() },
          'adjust-saved',
        ),
      );
    },
  };
});
vi.mock('../../recipes/editor/RecipeVersionReader', async () => {
  const React = await import('react');
  return {
    RecipeVersionReader: () => {
      React.useEffect(() => {
        mocks.readerMounts += 1;
      }, []);
      return React.createElement('p', { 'data-testid': 'reader' }, 'reader');
    },
  };
});

import { calculateRecipeDraft, updateRecipeDraft } from '../../recipes/draft/api';
import { getRecipe } from '../../recipes/editor/api';
import { listRecipeWizardOptions, type RecipeWizardOptions } from '../../recipes/wizard/api';
import { createDraft, getVersionWithEtag, publishVersion } from './api';
import { E02Route, editPermission, versionInputOf } from './E02Route';

const text = e02Text('en');
const lines = lineEditorText('en');
const draftLabels = recipeDraftEditorLabels((key, params) => translate(key, 'en', params));

const recipe = (draft: string | null): Recipe =>
  ({
    id: 'recipe-1',
    name: 'Citra Pale Ale',
    draft_version_id: draft,
    approved_version_id: draft ? null : 'version-0',
    is_favorite: false,
    is_locked: false,
    tag_ids: [],
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    version: 1,
  }) as unknown as Recipe;

const draftVersion = {
  id: 'version-1',
  recipe_id: 'recipe-1',
  number: 1,
  status: 'draft',
  kind: 'all_grain',
  batch_volume_l: 20,
  approved_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  version: 3,
  fermentables: [],
  hops: [],
  yeasts: [],
  miscs: [],
  water_additions: [],
  calc_summary: null,
  equipment_snapshot: { id: 'eq' },
} as unknown as RecipeVersion;

function renderRoute() {
  return render(<E02Route workspaceId="ws-1" recipeId="recipe-1" />);
}

beforeEach(() => {
  vi.mocked(getRecipe).mockReset();
  vi.mocked(listRecipeWizardOptions).mockReset();
  vi.mocked(listRecipeWizardOptions).mockRejectedValue(new Error('no options'));
  vi.mocked(getVersionWithEtag).mockReset();
  vi.mocked(createDraft).mockReset();
  vi.mocked(updateRecipeDraft).mockReset();
  vi.mocked(calculateRecipeDraft).mockReset();
  vi.mocked(publishVersion).mockReset();
  mocks.workspace = {
    status: 'ready',
    workspaceId: 'ws-1',
    mode: 'home',
    permissions: ['recipe.edit'],
  };
  mocks.access = 'on';
  mocks.readerMounts = 0;
  mocks.adjustMounts = 0;
  localStorage.setItem('demleme.locale', 'en');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('E02Route', () => {
  it('saves ingredient lines of the draft and shows the server calculation', async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe('version-1'));
    vi.mocked(getVersionWithEtag).mockResolvedValue({ version: draftVersion, etag: '"3"' });
    vi.mocked(updateRecipeDraft).mockResolvedValue({ body: {}, etag: '"4"' });
    vi.mocked(calculateRecipeDraft).mockResolvedValue({
      og_sg: 1.052,
      ibu: 38.127,
      color_srm: 7.261,
      abv_pct: 5.4,
    });
    renderRoute();

    fireEvent.click(
      await screen.findByRole('button', { name: `${lines.addLine}: ${lines.fermentables}` }),
    );
    const line = screen.getByRole('group', { name: lines.lineLabel(lines.fermentables, 1) });
    fireEvent.change(within(line).getByRole('textbox', { name: lines.name }), {
      target: { value: 'Pale malt' },
    });
    fireEvent.change(within(line).getByRole('textbox', { name: lines.amountKg }), {
      target: { value: '4.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: draftLabels.save }));

    await waitFor(() => expect(updateRecipeDraft).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateRecipeDraft).mock.calls[0]?.slice(0, 4)).toEqual([
      'ws-1',
      'version-1',
      { fermentables: [{ amount_kg: 4.5, name: 'Pale malt' }] },
      '"3"',
    ]);
    // The reader loads the saved version again.
    await waitFor(() => expect(mocks.readerMounts).toBe(2));
    // The adjust panel reads the saved version again, so its save does not get 412.
    await waitFor(() => expect(mocks.adjustMounts).toBe(2));

    fireEvent.click(screen.getByRole('button', { name: draftLabels.calculate }));
    const result = await screen.findByRole('region', { name: text.calculationHeading });
    expect(calculateRecipeDraft).toHaveBeenCalledWith('ws-1', 'version-1', expect.anything());
    expect(result).toHaveTextContent('1.052');
    // IBU and SRM show one decimal.
    expect(within(result).getByText('38.1')).toBeInTheDocument();
    expect(within(result).getByText('7.3')).toBeInTheDocument();
    expect(result).toHaveTextContent('5.4');
  });

  it('offers style and equipment by name and saves the selected ID', async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe('version-1'));
    vi.mocked(getVersionWithEtag).mockResolvedValue({
      version: { ...draftVersion, style_id: 'removed-style' } as RecipeVersion,
      etag: '"3"',
    });
    vi.mocked(updateRecipeDraft).mockResolvedValue({ body: {}, etag: '"4"' });
    vi.mocked(listRecipeWizardOptions).mockResolvedValue({
      equipment: [{ id: 'eq-1', name: 'Kettle 30 L' }],
      styleGuides: [{ id: 'g-1', name: 'BJCP' }],
      styles: [{ id: 's-1', guide_id: 'g-1', code: '18B', name: 'American Pale Ale' }],
    } as unknown as RecipeWizardOptions);
    renderRoute();

    const equipment = await screen.findByRole('combobox', {
      name: translate('ui.recipe_wizard.equipment_label', 'en'),
    });
    const style = screen.getByRole('combobox', {
      name: translate('ui.recipe_wizard.style_label', 'en'),
    });
    expect(
      within(style).getByRole('option', { name: 'BJCP · 18B · American Pale Ale' }),
    ).toHaveValue('s-1');
    // A stored style that the list does not contain stays selected.
    expect(style).toHaveValue('removed-style');

    fireEvent.change(equipment, { target: { value: 'eq-1' } });
    fireEvent.click(screen.getByRole('button', { name: draftLabels.save }));
    await waitFor(() => expect(updateRecipeDraft).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateRecipeDraft).mock.calls[0]?.[2]).toEqual({ equipment_id: 'eq-1' });
  });

  it('keeps the ID fields when the names cannot be loaded', async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe('version-1'));
    vi.mocked(getVersionWithEtag).mockResolvedValue({ version: draftVersion, etag: '"3"' });
    renderRoute();
    expect(await screen.findByRole('textbox', { name: draftLabels.equipmentId })).toBeEnabled();
  });

  it('publishes the saved draft and then offers the batch start', async () => {
    vi.mocked(getRecipe)
      .mockResolvedValueOnce(recipe('version-1'))
      .mockResolvedValueOnce(recipe(null));
    vi.mocked(getVersionWithEtag).mockResolvedValue({ version: draftVersion, etag: '"3"' });
    vi.mocked(updateRecipeDraft).mockResolvedValue({ body: {}, etag: '"4"' });
    vi.mocked(publishVersion).mockResolvedValue({ ...draftVersion, status: 'approved' });
    renderRoute();

    fireEvent.click(
      await screen.findByRole('button', { name: `${lines.addLine}: ${lines.fermentables}` }),
    );
    fireEvent.click(screen.getByRole('button', { name: draftLabels.save }));
    await waitFor(() => expect(updateRecipeDraft).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: draftLabels.save })).toBeDisabled(),
    );

    fireEvent.click(screen.getByRole('button', { name: text.publish }));

    expect(await screen.findByText(text.published)).toBeInTheDocument();
    expect(publishVersion).toHaveBeenCalledWith('ws-1', 'version-1', '"4"');
    expect(await screen.findByText(text.noDraft)).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: translate('ui.start_batch.title', 'en') });
    // The header link lives in RecipeDetailLinks (mocked here); this one is the publish result.
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '#/recipes/recipe-1/start-batch');
  });

  it('starts a new draft when the recipe has none', async () => {
    vi.mocked(getRecipe)
      .mockResolvedValueOnce(recipe(null))
      .mockResolvedValueOnce(recipe('version-1'));
    vi.mocked(createDraft).mockResolvedValue(draftVersion);
    vi.mocked(getVersionWithEtag).mockResolvedValue({ version: draftVersion, etag: '"3"' });
    renderRoute();

    fireEvent.click(await screen.findByRole('button', { name: text.newDraft }));

    expect(createDraft).toHaveBeenCalledWith('ws-1', 'recipe-1');
    expect(
      await screen.findByRole('button', { name: `${lines.addLine}: ${lines.hops}` }),
    ).toBeInTheDocument();
  });

  it('does not offer a new draft without the edit permission', async () => {
    mocks.workspace = { status: 'ready', workspaceId: 'ws-1', permissions: ['cost.view'] };
    vi.mocked(getRecipe).mockResolvedValue(recipe(null));
    renderRoute();

    expect(await screen.findByRole('button', { name: text.newDraft })).toBeDisabled();
  });

  it('shows a load error and loads again on retry', async () => {
    vi.mocked(getRecipe)
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(recipe(null));
    renderRoute();

    expect(await screen.findByText(text.draftLoadFailed)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.noDraft)).toBeInTheDocument();
  });

  it('loads the reader again after a rename', async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe(null));
    renderRoute();
    await screen.findByText(text.noDraft);

    fireEvent.click(screen.getByRole('button', { name: 'recipe-renamed' }));

    await waitFor(() => expect(mocks.readerMounts).toBe(2));
  });

  it('shows the target adjust panel for the draft', async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe('version-1'));
    vi.mocked(getVersionWithEtag).mockResolvedValue({ version: draftVersion, etag: '"3"' });
    renderRoute();

    const panel = await screen.findByTestId('target-adjust');
    expect(panel).toHaveTextContent('ws-1/version-1');
  });

  it('does not show the target adjust panel without the edit permission', async () => {
    mocks.workspace = {
      status: 'ready',
      workspaceId: 'ws-1',
      mode: 'home',
      permissions: ['cost.view'],
    };
    vi.mocked(getRecipe).mockResolvedValue(recipe('version-1'));
    vi.mocked(getVersionWithEtag).mockResolvedValue({ version: draftVersion, etag: '"3"' });
    renderRoute();

    await waitFor(() => expect(getVersionWithEtag).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText(text.loadingDraft)).not.toBeInTheDocument());
    expect(screen.queryByTestId('target-adjust')).not.toBeInTheDocument();
  });

  it('loads the draft and its ETag again after the target adjust panel saves', async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe('version-1'));
    vi.mocked(getVersionWithEtag)
      .mockResolvedValueOnce({ version: draftVersion, etag: '"3"' })
      .mockResolvedValueOnce({ version: draftVersion, etag: '"9"' });
    vi.mocked(updateRecipeDraft).mockResolvedValue({ body: {}, etag: '"10"' });
    renderRoute();

    const panel = await screen.findByTestId('target-adjust');
    fireEvent.click(within(panel).getByRole('button', { name: 'adjust-saved' }));

    await waitFor(() => expect(getVersionWithEtag).toHaveBeenCalledTimes(2));

    fireEvent.click(
      await screen.findByRole('button', { name: `${lines.addLine}: ${lines.fermentables}` }),
    );
    const line = screen.getByRole('group', { name: lines.lineLabel(lines.fermentables, 1) });
    fireEvent.change(within(line).getByRole('textbox', { name: lines.name }), {
      target: { value: 'Pale malt' },
    });
    fireEvent.change(within(line).getByRole('textbox', { name: lines.amountKg }), {
      target: { value: '4.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: draftLabels.save }));

    await waitFor(() => expect(updateRecipeDraft).toHaveBeenCalledTimes(1));
    // The new ETag of the reloaded draft, not the stale one of the first load.
    expect(vi.mocked(updateRecipeDraft).mock.calls[0]?.[3]).toBe('"9"');
  });
});

describe('E02 helpers', () => {
  it('keeps only the editable properties of a version', () => {
    const input = versionInputOf(draftVersion);
    expect(input).toMatchObject({ kind: 'all_grain', batch_volume_l: 20, fermentables: [] });
    expect(input).not.toHaveProperty('equipment_snapshot');
    expect(input).not.toHaveProperty('status');
    expect(input).not.toHaveProperty('id');
  });

  it('maps the session permissions to the editor permission', () => {
    expect(editPermission(undefined)).toBe('allowed');
    expect(editPermission(['recipe.edit'])).toBe('allowed');
    expect(editPermission(['cost.view'])).toBe('denied');
  });
});
