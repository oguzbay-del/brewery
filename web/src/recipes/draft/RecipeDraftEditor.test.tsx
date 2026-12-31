import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StaleVersionError } from '../../api/errors';

const api = vi.hoisted(() => ({
  calculateRecipeDraft: vi.fn(),
  createRecipe: vi.fn(),
  newIdempotencyKey: vi.fn(() => 'key-1'),
  updateRecipeDraft: vi.fn(),
}));

vi.mock('./api', () => api);

import { RecipeDraftEditor } from './RecipeDraftEditor';
import type { RecipeDraftEditorLabels, RecipeDraftEditorProps } from './RecipeDraftEditor';
import type { Recipe, RecipeLineSections, VersionInput } from './api';

const labels: RecipeDraftEditorLabels = {
  createTitle: 'Create recipe',
  editTitle: 'Edit draft',
  recipeName: 'Recipe name',
  recipeNotes: 'Recipe notes',
  folderId: 'Folder ID',
  tagIds: 'Tag IDs',
  versionHeading: 'Draft details',
  kind: 'Recipe kind',
  styleId: 'Style ID',
  equipmentId: 'Equipment ID',
  batchVolume: 'Batch volume',
  boilVolume: 'Boil volume',
  boilTime: 'Boil time',
  efficiency: 'Efficiency',
  targetOg: 'Target OG',
  targetFg: 'Target FG',
  targetIbu: 'Target IBU',
  targetSrm: 'Target SRM',
  targetAbv: 'Target ABV',
  targetCo2: 'Target CO2',
  changeNote: 'Change note',
  save: 'Save',
  saving: 'Saving',
  saved: 'Saved',
  cancel: 'Cancel',
  calculate: 'Calculate',
  calculating: 'Calculating',
  calculationComplete: 'Calculation complete',
  nameRequired: 'Recipe name is required',
  nameTooLong: 'Recipe name is too long',
  numberInvalid: 'Enter a valid number',
  validationFailed: 'The server rejected the values',
  saveFailed: 'Could not save',
  permissionDenied: 'Permission denied',
  moduleReadOnly: 'This module is read only',
  moduleDisabled: 'This module is disabled',
  accessUnknown: 'Write access is not available',
  conflict: 'The draft changed elsewhere',
  reapplyChanges: 'Reapply my changes',
  discardChanges: 'Use server version',
  calculationFailed: 'Could not calculate',
};

const kindOptions = [
  { value: 'extract', label: 'Extract' },
  { value: 'partial_mash', label: 'Partial mash' },
  { value: 'all_grain', label: 'All grain' },
  { value: 'cider', label: 'Cider' },
  { value: 'mead', label: 'Mead' },
  { value: 'wine', label: 'Wine' },
  { value: 'seltzer', label: 'Seltzer' },
] as const;

const createdRecipe: Recipe = {
  id: 'recipe-1',
  name: 'Test recipe',
  is_favorite: false,
  is_locked: false,
  tag_ids: [],
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  version: 1,
  draft_version_id: 'draft-1',
};

const initialDraft: VersionInput = {
  kind: 'all_grain',
  target_og_sg: 1.05,
  fermentables: [],
  hops: [{ name: 'Citra', amount_kg: 0.02, usage: 'boil', time_min: 60, alpha_pct: 12 }],
};

type CreateOverrides = Partial<
  Pick<
    Extract<RecipeDraftEditorProps, { mode: 'create' }>,
    'moduleAccess' | 'permission' | 'onCancel' | 'onCreateIntentChange' | 'initialCreateIntent'
  >
>;

type EditOverrides = Partial<
  Pick<
    Extract<RecipeDraftEditorProps, { mode: 'edit' }>,
    | 'moduleAccess'
    | 'permission'
    | 'renderLineSections'
    | 'renderCalculation'
    | 'onCalculation'
    | 'onConflict'
    | 'lockedByOther'
  >
>;

function renderCreate(overrides: CreateOverrides = {}) {
  return render(
    <RecipeDraftEditor
      mode="create"
      workspaceId="workspace-1"
      moduleAccess="on"
      permission="allowed"
      labels={labels}
      kindOptions={kindOptions}
      {...overrides}
    />,
  );
}

function renderEdit(overrides: EditOverrides = {}) {
  return render(
    <RecipeDraftEditor
      mode="edit"
      workspaceId="workspace-1"
      versionId="draft-1"
      etag='"version-1"'
      initialDraft={initialDraft}
      moduleAccess="on"
      permission="allowed"
      labels={labels}
      kindOptions={kindOptions}
      {...overrides}
    />,
  );
}

function submitForm(): void {
  const form = document.querySelector('form');
  if (!form) throw new Error('Recipe form was not rendered');
  fireEvent.submit(form);
}

beforeEach(() => {
  api.calculateRecipeDraft.mockReset();
  api.createRecipe.mockReset();
  api.newIdempotencyKey.mockReset();
  api.newIdempotencyKey.mockReturnValue('key-1');
  api.updateRecipeDraft.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('RecipeDraftEditor', () => {
  it('validates the recipe name before it creates a recipe', () => {
    renderCreate();

    submitForm();

    expect(screen.getByText(labels.nameRequired)).toBeInTheDocument();
    expect(api.createRecipe).not.toHaveBeenCalled();
  });

  it('keeps named form controls focusable in reading order', () => {
    renderCreate();
    const controls = [
      screen.getByLabelText(labels.recipeName),
      screen.getByLabelText(labels.recipeNotes),
      screen.getByLabelText(labels.folderId),
      screen.getByLabelText(labels.tagIds),
    ];

    expect(controls.every((control) => (control as HTMLElement).tabIndex === 0)).toBe(true);
    controls[0]?.focus();
    expect(document.activeElement).toBe(controls[0]);
    controls[1]?.focus();
    expect(document.activeElement).toBe(controls[1]);
  });

  it('keeps a clean edit draft editable while save stays disabled', () => {
    renderEdit();

    expect(screen.getByLabelText(labels.targetOg)).toBeEnabled();
    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();
  });

  it('rejects invalid numbers before it updates a draft', () => {
    renderEdit();
    fireEvent.change(screen.getByLabelText(labels.targetOg), {
      target: { value: 'not-a-number' },
    });

    submitForm();

    expect(screen.getByText(labels.numberInvalid)).toBeInTheDocument();
    expect(api.updateRecipeDraft).not.toHaveBeenCalled();
  });

  it('does not patch a field that returns to its saved value', () => {
    renderEdit();
    const targetOg = screen.getByLabelText(labels.targetOg);

    fireEvent.change(targetOg, { target: { value: '1.055' } });
    fireEvent.change(targetOg, { target: { value: '1.05' } });
    submitForm();

    expect(api.updateRecipeDraft).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();
  });

  it('creates a recipe with metadata and the untouched initial draft fields', async () => {
    const onCreated = vi.fn();
    api.createRecipe.mockResolvedValue(createdRecipe);
    render(
      <RecipeDraftEditor
        mode="create"
        workspaceId="workspace-1"
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
        initialMetadata={{ notes: 'First note', tag_ids: ['tag-1'] }}
        initialDraft={initialDraft}
        onCreated={onCreated}
      />,
    );

    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: '  Test recipe  ' },
    });
    submitForm();

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdRecipe));
    expect(api.createRecipe).toHaveBeenCalledWith(
      'workspace-1',
      {
        name: 'Test recipe',
        folder_id: null,
        notes: 'First note',
        tag_ids: ['tag-1'],
        version: initialDraft,
      },
      'key-1',
      expect.any(AbortSignal),
    );
  });

  it('retries a create with the same idempotency key when the request fails', async () => {
    const onCreateIntentChange = vi.fn();
    api.createRecipe.mockRejectedValueOnce(new Error('temporary')).mockResolvedValue(createdRecipe);
    renderCreate({ onCreateIntentChange });
    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: 'Test recipe' },
    });

    submitForm();
    await screen.findByText(labels.saveFailed);
    expect(screen.getByLabelText(labels.recipeName)).toBeDisabled();
    submitForm();

    await waitFor(() => expect(api.createRecipe).toHaveBeenCalledTimes(2));
    expect(api.createRecipe.mock.calls[0]?.[2]).toBe('key-1');
    expect(api.createRecipe.mock.calls[1]?.[2]).toBe('key-1');
    expect(api.createRecipe.mock.calls[0]?.[1]).toEqual(api.createRecipe.mock.calls[1]?.[1]);
    expect(onCreateIntentChange.mock.calls[0]?.[0]).toEqual({
      payload: api.createRecipe.mock.calls[0]?.[1],
      idempotencyKey: 'key-1',
    });
    expect(onCreateIntentChange).toHaveBeenLastCalledWith(null);
  });

  it('does not send duplicate requests when save is submitted rapidly', () => {
    api.createRecipe.mockReturnValue(new Promise(() => {}));
    renderCreate();
    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: 'Test recipe' },
    });

    submitForm();
    submitForm();

    expect(api.createRecipe).toHaveBeenCalledOnce();
  });

  it('aborts and resets state when the workspace changes', () => {
    let requestSignal: AbortSignal | undefined;
    api.createRecipe.mockImplementation(
      (_workspaceId: string, _payload: unknown, _key: string, signal: AbortSignal) => {
        requestSignal = signal;
        return new Promise(() => {});
      },
    );
    const view = render(
      <RecipeDraftEditor
        mode="create"
        workspaceId="workspace-1"
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );
    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: 'First workspace recipe' },
    });
    submitForm();

    view.rerender(
      <RecipeDraftEditor
        mode="create"
        workspaceId="workspace-2"
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );

    expect(requestSignal?.aborted).toBe(true);
    expect(screen.getByLabelText(labels.recipeName)).toHaveValue('');
  });

  it('aborts the old edit when the version changes and ignores its late response', async () => {
    let requestSignal: AbortSignal | undefined;
    let resolveOld: ((value: { body: unknown; etag: string }) => void) | undefined;
    const onSavedOld = vi.fn();
    api.updateRecipeDraft
      .mockImplementationOnce(
        (
          _workspaceId: string,
          _versionId: string,
          _patch: VersionInput,
          _etag: string,
          signal: AbortSignal,
        ) => {
          requestSignal = signal;
          return new Promise((resolve) => {
            resolveOld = resolve;
          });
        },
      )
      .mockResolvedValueOnce({ body: { version: 2 }, etag: '"version-2"' });
    const view = render(
      <RecipeDraftEditor
        mode="edit"
        workspaceId="workspace-1"
        versionId="draft-1"
        etag='"version-1"'
        initialDraft={initialDraft}
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
        onSaved={onSavedOld}
      />,
    );
    fireEvent.change(screen.getByLabelText(labels.targetOg), {
      target: { value: '1.055' },
    });
    submitForm();

    view.rerender(
      <RecipeDraftEditor
        mode="edit"
        workspaceId="workspace-1"
        versionId="draft-2"
        etag='"version-7"'
        initialDraft={{ kind: 'mead', target_og_sg: 1.07 }}
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );
    resolveOld?.({ body: { version: 2 }, etag: '"version-2"' });
    await waitFor(() => expect(requestSignal?.aborted).toBe(true));

    expect(screen.getByLabelText(labels.targetOg)).toHaveValue('1.07');
    expect(onSavedOld).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(labels.targetOg), {
      target: { value: '1.08' },
    });
    submitForm();

    await waitFor(() =>
      expect(api.updateRecipeDraft).toHaveBeenLastCalledWith(
        'workspace-1',
        'draft-2',
        { target_og_sg: 1.08 },
        '"version-7"',
        expect.any(AbortSignal),
      ),
    );
  });

  it('aborts a write immediately when verified write access is revoked', () => {
    let requestSignal: AbortSignal | undefined;
    api.updateRecipeDraft.mockImplementation(
      (
        _workspaceId: string,
        _versionId: string,
        _patch: VersionInput,
        _etag: string,
        signal: AbortSignal,
      ) => {
        requestSignal = signal;
        return new Promise(() => {});
      },
    );
    const view = renderEdit();
    fireEvent.change(screen.getByLabelText(labels.targetOg), {
      target: { value: '1.055' },
    });
    submitForm();

    view.rerender(
      <RecipeDraftEditor
        mode="edit"
        workspaceId="workspace-1"
        versionId="draft-1"
        etag='"version-1"'
        initialDraft={initialDraft}
        moduleAccess="on"
        permission="denied"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );

    expect(requestSignal?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();
  });

  it('requires a fresh server revision before reapplying changes after 412', async () => {
    const stale = new StaleVersionError(412, null);
    api.updateRecipeDraft
      .mockRejectedValueOnce(stale)
      .mockResolvedValueOnce({ body: { version: 8 }, etag: '"version-8"' });
    const view = renderEdit();
    fireEvent.change(screen.getByLabelText(labels.targetOg), {
      target: { value: '1.055' },
    });
    submitForm();
    expect(await screen.findByText(labels.conflict)).toBeInTheDocument();

    view.rerender(
      <RecipeDraftEditor
        mode="edit"
        workspaceId="workspace-1"
        versionId="draft-1"
        etag='"version-7"'
        initialDraft={{ ...initialDraft, target_og_sg: 1.06 }}
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: labels.reapplyChanges }));
    submitForm();

    await waitFor(() =>
      expect(api.updateRecipeDraft).toHaveBeenLastCalledWith(
        'workspace-1',
        'draft-1',
        { target_og_sg: 1.055 },
        '"version-7"',
        expect.any(AbortSignal),
      ),
    );
  });

  it('shows the differences of the 412 body and reapplies with its ETag', async () => {
    const stale = new StaleVersionError(412, {
      code: 'version_mismatch',
      current: { version: 9, target_og_sg: 1.06, conflicting_fields: ['target_og_sg'] },
    } as unknown as ConstructorParameters<typeof StaleVersionError>[1]);
    api.updateRecipeDraft
      .mockRejectedValueOnce(stale)
      .mockResolvedValueOnce({ body: {}, etag: '"10"' });
    renderEdit();
    fireEvent.change(screen.getByLabelText(labels.targetOg), { target: { value: '1.055' } });
    submitForm();

    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent(`${labels.targetOg}1.0551.06`);
    fireEvent.click(screen.getByRole('button', { name: labels.reapplyChanges }));
    submitForm();
    await waitFor(() =>
      expect(api.updateRecipeDraft).toHaveBeenLastCalledWith(
        'workspace-1',
        'draft-1',
        { target_og_sg: 1.055 },
        '"9"',
        expect.any(AbortSignal),
      ),
    );
  });

  it('is read-only while another user holds the edit session', () => {
    renderEdit({ lockedByOther: true });
    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();
  });

  it('takes the server revision and drops local changes after a 412 discard', async () => {
    api.updateRecipeDraft
      .mockRejectedValueOnce(new StaleVersionError(412, null))
      .mockResolvedValueOnce({ body: { version: 8 }, etag: '"version-8"' });
    const view = renderEdit();
    fireEvent.change(screen.getByLabelText(labels.targetOg), { target: { value: '1.055' } });
    submitForm();
    expect(await screen.findByText(labels.conflict)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.discardChanges })).toBeDisabled();

    view.rerender(
      <RecipeDraftEditor
        mode="edit"
        workspaceId="workspace-1"
        versionId="draft-1"
        etag='"version-7"'
        initialDraft={{ ...initialDraft, target_og_sg: 1.06 }}
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: labels.discardChanges }));

    expect(screen.queryByText(labels.conflict)).not.toBeInTheDocument();
    expect(screen.getByLabelText(labels.targetOg)).toHaveValue('1.06');
    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();
    submitForm();
    expect(api.updateRecipeDraft).toHaveBeenCalledOnce();

    fireEvent.change(screen.getByLabelText(labels.targetIbu), { target: { value: '30' } });
    submitForm();
    await waitFor(() =>
      expect(api.updateRecipeDraft).toHaveBeenLastCalledWith(
        'workspace-1',
        'draft-1',
        { target_ibu: 30 },
        '"version-7"',
        expect.any(AbortSignal),
      ),
    );
  });

  it('resets a pending save after an access change and ignores its late response', async () => {
    let resolveOld: ((value: { body: unknown; etag: string }) => void) | undefined;
    api.updateRecipeDraft
      .mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)))
      .mockResolvedValueOnce({ body: { version: 2 }, etag: '"version-2"' });
    const onSaved = vi.fn();
    const editor = (permission: 'allowed' | 'denied') => (
      <RecipeDraftEditor
        mode="edit"
        workspaceId="workspace-1"
        versionId="draft-1"
        etag='"version-1"'
        initialDraft={initialDraft}
        moduleAccess="on"
        permission={permission}
        labels={labels}
        kindOptions={kindOptions}
        onSaved={onSaved}
      />
    );
    const view = render(editor('allowed'));
    fireEvent.change(screen.getByLabelText(labels.targetOg), { target: { value: '1.055' } });
    submitForm();
    expect(screen.getByRole('button', { name: labels.saving })).toBeDisabled();

    view.rerender(editor('denied'));
    view.rerender(editor('allowed'));
    await act(async () => resolveOld?.({ body: { version: 9 }, etag: '"version-9"' }));

    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByText(labels.saved)).not.toBeInTheDocument();
    expect(screen.getByLabelText(labels.targetOg)).toHaveValue('1.055');
    expect(screen.getByRole('button', { name: labels.save })).toBeEnabled();
    submitForm();

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ version: 2 }, '"version-2"'));
    expect(api.updateRecipeDraft.mock.calls[1]?.slice(2, 4)).toEqual([
      { target_og_sg: 1.055 },
      '"version-1"',
    ]);
  });

  it('retries a restored create intent with its own key and payload', async () => {
    const onCreateIntentChange = vi.fn();
    const intent = { payload: { name: 'Restored recipe' }, idempotencyKey: 'restored-key' };
    api.createRecipe.mockResolvedValue(createdRecipe);
    renderCreate({ initialCreateIntent: intent, onCreateIntentChange });

    submitForm();

    await waitFor(() => expect(onCreateIntentChange).toHaveBeenCalledWith(null));
    expect(api.createRecipe).toHaveBeenCalledWith(
      'workspace-1',
      intent.payload,
      'restored-key',
      expect.any(AbortSignal),
    );
    expect(api.newIdempotencyKey).not.toHaveBeenCalled();
  });

  it('renders only the contract-backed recipe kinds with host-provided labels', () => {
    renderCreate();
    const kind = screen.getByLabelText(labels.kind) as HTMLSelectElement;

    expect(Array.from(kind.options).map((option) => option.value)).toEqual([
      '',
      ...kindOptions.map((option) => option.value),
    ]);
    expect(screen.getByRole('option', { name: 'Partial mash' })).toBeInTheDocument();
  });

  it('patches only changed draft fields and leaves all untouched line arrays alone', async () => {
    api.updateRecipeDraft.mockResolvedValue({ body: { version: 2 }, etag: '"version-2"' });
    renderEdit();

    fireEvent.change(screen.getByLabelText(labels.targetOg), { target: { value: '1.055' } });
    submitForm();

    await waitFor(() =>
      expect(api.updateRecipeDraft).toHaveBeenCalledWith(
        'workspace-1',
        'draft-1',
        { target_og_sg: 1.055 },
        '"version-1"',
        expect.any(AbortSignal),
      ),
    );
    expect(api.updateRecipeDraft.mock.calls[0]?.[2]).not.toHaveProperty('hops');
    expect(api.updateRecipeDraft.mock.calls[0]?.[2]).not.toHaveProperty('fermentables');
  });

  it('allows the host to replace a line section only after an explicit edit', async () => {
    api.updateRecipeDraft.mockResolvedValue({ body: { version: 2 }, etag: '"version-2"' });
    renderEdit({
      renderLineSections: (
        _draft: VersionInput,
        onChange: (sections: RecipeLineSections) => void,
      ) => (
        <button type="button" onClick={() => onChange({ hops: [] })}>
          Remove hops
        </button>
      ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove hops' }));
    submitForm();

    await waitFor(() =>
      expect(api.updateRecipeDraft).toHaveBeenCalledWith(
        'workspace-1',
        'draft-1',
        { hops: [] },
        '"version-1"',
        expect.any(AbortSignal),
      ),
    );
  });

  it('shows conflict feedback when the server rejects a stale revision', async () => {
    const stale = new StaleVersionError(412, null);
    const onConflict = vi.fn();
    api.updateRecipeDraft.mockRejectedValue(stale);
    renderEdit({ onConflict });
    fireEvent.change(screen.getByLabelText(labels.targetOg), { target: { value: '1.055' } });

    submitForm();

    expect(await screen.findByText(labels.conflict)).toBeInTheDocument();
    expect(onConflict).toHaveBeenCalledWith(stale);
  });

  it('disables save when the module is read only', () => {
    renderCreate({ moduleAccess: 'read_only' });

    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();
    expect(screen.getByText(labels.moduleReadOnly)).toBeInTheDocument();
  });

  it('shows server permission denial feedback', async () => {
    api.createRecipe.mockRejectedValue(Object.assign(new Error('forbidden'), { status: 403 }));
    renderCreate();
    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: 'Test recipe' },
    });

    submitForm();

    expect(await screen.findByText(labels.permissionDenied)).toBeInTheDocument();
  });

  it('keeps writes blocked after a server 403 until host access changes', async () => {
    api.createRecipe
      .mockRejectedValueOnce(Object.assign(new Error('forbidden'), { status: 403 }))
      .mockResolvedValueOnce(createdRecipe);
    const view = renderCreate();
    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: 'Test recipe' },
    });
    submitForm();
    expect(await screen.findByText(labels.permissionDenied)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.save })).toBeDisabled();

    view.rerender(
      <RecipeDraftEditor
        mode="create"
        workspaceId="workspace-1"
        moduleAccess="on"
        permission="unknown"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );
    view.rerender(
      <RecipeDraftEditor
        mode="create"
        workspaceId="workspace-1"
        moduleAccess="on"
        permission="allowed"
        labels={labels}
        kindOptions={kindOptions}
      />,
    );
    expect(screen.getByRole('button', { name: labels.save })).toBeEnabled();
    submitForm();
    await waitFor(() => expect(api.createRecipe).toHaveBeenCalledTimes(2));
    expect(api.createRecipe.mock.calls[0]?.[2]).toBe(api.createRecipe.mock.calls[1]?.[2]);
    expect(api.createRecipe.mock.calls[0]?.[1]).toEqual(api.createRecipe.mock.calls[1]?.[1]);
  });

  it('aborts an in-flight save when the host cancels the editor', async () => {
    const onCancel = vi.fn();
    let requestSignal: AbortSignal | undefined;
    api.createRecipe.mockImplementation(
      (_workspaceId: string, _payload: unknown, _key: string, signal: AbortSignal) => {
        requestSignal = signal;
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
      },
    );
    renderCreate({ onCancel });
    fireEvent.change(screen.getByLabelText(labels.recipeName), {
      target: { value: 'Test recipe' },
    });

    submitForm();
    fireEvent.click(screen.getByRole('button', { name: labels.cancel }));

    expect(requestSignal?.aborted).toBe(true);
    expect(onCancel).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByText(labels.saveFailed)).not.toBeInTheDocument());
  });

  it('returns the calculation response from the server without changing it', async () => {
    const serverResult = { og_sg: 1.055, source: 'engine' };
    const onCalculation = vi.fn();
    api.calculateRecipeDraft.mockResolvedValue(serverResult);
    renderEdit({
      onCalculation,
      renderCalculation: (result: unknown) => (
        <output data-testid="calculation">{JSON.stringify(result)}</output>
      ),
    });

    fireEvent.click(screen.getByRole('button', { name: labels.calculate }));

    expect(await screen.findByTestId('calculation')).toHaveTextContent(
      JSON.stringify(serverResult),
    );
    expect(onCalculation).toHaveBeenCalledWith(serverResult);
    expect(api.calculateRecipeDraft).toHaveBeenCalledWith(
      'workspace-1',
      'draft-1',
      expect.any(AbortSignal),
    );
  });
});
