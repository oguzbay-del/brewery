import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecipeCopyPicker } from './RecipeCopyPicker';

vi.mock('../../i18n/locale', () => ({ useLocale: () => 'en' }));
const draftApi = vi.hoisted(() => ({
  createRecipe: vi.fn(),
  newIdempotencyKey: vi.fn(() => 'key-1'),
}));
vi.mock('../draft/api', () => draftApi);
const listApi = vi.hoisted(() => ({ listRecipes: vi.fn() }));
vi.mock('../list/api', () => listApi);
const editorApi = vi.hoisted(() => ({ getRecipeVersion: vi.fn() }));
vi.mock('../editor/api', () => editorApi);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('RecipeCopyPicker', () => {
  it('makes a new draft with the content of the chosen recipe, without line ids', async () => {
    const source = { id: 'r1', name: 'Pale', draft_version_id: 'v1', tag_ids: [] };
    listApi.listRecipes.mockResolvedValue({ items: [source], next_cursor: null });
    editorApi.getRecipeVersion.mockResolvedValue({
      id: 'v1',
      kind: 'all_grain',
      style_id: null,
      hops: [{ id: 'line', name: 'Citra', amount_kg: 0.02 }],
    });
    draftApi.createRecipe.mockResolvedValue({ id: 'r2' });
    const onCreated = vi.fn();
    render(<RecipeCopyPicker workspaceId="w1" onCreated={onCreated} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copy Pale' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'r2' }));
    expect(draftApi.createRecipe).toHaveBeenCalledWith(
      'w1',
      {
        name: 'Pale (copy)',
        folder_id: null,
        notes: null,
        tag_ids: [],
        version: { kind: 'all_grain', hops: [{ name: 'Citra', amount_kg: 0.02 }] },
      },
      'key-1',
    );
  });
});
