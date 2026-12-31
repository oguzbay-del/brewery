import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

vi.mock('../../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

const draftApi = vi.hoisted(() => ({
  createRecipe: vi.fn(),
  newIdempotencyKey: vi.fn(() => 'key-1'),
}));
vi.mock('../draft/api', () => draftApi);

const draft = { name: 'Pale ale', version: { kind: 'all_grain' } };
vi.mock('./RecipeWizard', () => ({
  RecipeWizard: ({
    onDraft,
    onCancel,
  }: {
    onDraft: (d: unknown) => void;
    onCancel: () => void;
  }) => (
    <>
      <button type="button" onClick={() => onDraft(draft)}>
        Create draft
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </>
  ),
}));

vi.mock('./TemplatePicker', () => ({
  TemplatePicker: ({
    onCreated,
    onBack,
  }: {
    onCreated: (r: unknown) => void;
    onBack: () => void;
  }) => (
    <>
      <button type="button" onClick={() => onCreated({ id: 'copied' })}>
        Copy template
      </button>
      <button type="button" onClick={onBack}>
        Back to blank
      </button>
    </>
  ),
}));

vi.mock('./RecipeCopyPicker', () => ({
  RecipeCopyPicker: ({ onCreated }: { onCreated: (r: unknown) => void }) => (
    <button type="button" onClick={() => onCreated({ id: 'duplicated' })}>
      Copy recipe
    </button>
  ),
}));

import NewRecipeRoute from './NewRecipeRoute';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('NewRecipeRoute', () => {
  it('creates the recipe from the wizard draft and reports it', async () => {
    draftApi.createRecipe.mockResolvedValue({ id: 'r1' });
    const onCreated = vi.fn();
    render(<NewRecipeRoute workspaceId="w1" onCreated={onCreated} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'r1' }));
    expect(draftApi.createRecipe).toHaveBeenCalledWith('w1', draft, 'key-1');
  });

  it('retries a failed creation with the same idempotency key', async () => {
    draftApi.createRecipe
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce({ id: 'r2' });
    const onCreated = vi.fn();
    render(<NewRecipeRoute workspaceId="w1" onCreated={onCreated} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Could not save')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'r2' }));
    expect(draftApi.createRecipe).toHaveBeenNthCalledWith(2, 'w1', draft, 'key-1');
    expect(draftApi.newIdempotencyKey).toHaveBeenCalledTimes(1);
  });

  it('offers no retry when creating recipes is not allowed', async () => {
    draftApi.createRecipe.mockRejectedValue(new ApiError(403, null));
    render(<NewRecipeRoute workspaceId="w1" onCreated={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));

    expect(await screen.findByText('Permission denied')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('passes cancel to the caller', () => {
    const onCancel = vi.fn();
    render(<NewRecipeRoute workspaceId="w1" onCreated={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('starts from a template and reports the copied recipe', async () => {
    const onCreated = vi.fn();
    render(<NewRecipeRoute workspaceId="w1" onCreated={onCreated} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Start from a template' }));
    expect(screen.queryByRole('button', { name: 'Create draft' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copy template' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'copied' }));
    expect(draftApi.createRecipe).not.toHaveBeenCalled();
  });

  it('starts from an existing recipe and links to the import screen', () => {
    const onCreated = vi.fn();
    render(<NewRecipeRoute workspaceId="w1" onCreated={onCreated} onCancel={vi.fn()} />);

    expect(screen.getByRole('link', { name: 'Import a recipe file' })).toHaveAttribute(
      'href',
      '#/import',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start from an existing recipe' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy recipe' }));

    expect(onCreated).toHaveBeenCalledWith({ id: 'duplicated' });
  });

  it('goes back from the templates to the blank wizard', () => {
    render(<NewRecipeRoute workspaceId="w1" onCreated={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Start from a template' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to blank' }));

    expect(screen.getByRole('button', { name: 'Create draft' })).toBeTruthy();
  });
});
