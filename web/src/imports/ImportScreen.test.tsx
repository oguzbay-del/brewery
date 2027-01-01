import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/errors';
import type { ImportPreview } from './api';

const api = vi.hoisted(() => ({
  IMPORT_FORMATS: ['BeerXML', 'BeerJSON', 'beersmith', 'Brewfather'],
  createImport: vi.fn(),
  getImport: vi.fn(),
  applyImport: vi.fn(),
  newIdempotencyKey: vi.fn(() => 'key-1'),
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : typeof error === 'string' ? error : '',
}));

const listEquipment = vi.hoisted(() => vi.fn());

vi.mock('./api', () => api);
vi.mock('../equipment/api', () => ({ listEquipment }));
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import ImportScreen from './ImportScreen';

const preview: ImportPreview = {
  id: 'imp-1',
  format: 'beerxml',
  status: 'parsed',
  file_name: 'recipe.xml',
  recipes: [
    {
      index: 0,
      name: 'Saison Dupont',
      kind: 'all_grain',
      style: 'Saison',
      equipment: 'Test kettle',
      source: {},
      lines: [1, 1, 1, 0],
      warnings: ['unknown fermentable: Mystery malt'],
      matches: [],
    },
  ],
  equipment: ['Test kettle'],
  warnings: [],
};

function renderScreen() {
  return render(<ImportScreen workspaceId="ws-1" />);
}

function chooseFile(name = 'recipe.xml') {
  const file = new File(['<recipes/>'], name, { type: 'text/xml' });
  fireEvent.change(screen.getByLabelText('Recipe file'), { target: { files: [file] } });
  return file;
}

function submit() {
  fireEvent.submit(screen.getByTestId('import-form'));
}

function screenState() {
  return screen.getByTestId('import-screen').dataset.state;
}

beforeEach(() => {
  listEquipment.mockReset();
  listEquipment.mockResolvedValue({ items: [] });
  api.createImport.mockReset();
  api.getImport.mockReset();
  api.applyImport.mockReset();
  api.newIdempotencyKey.mockReset();
  api.newIdempotencyKey.mockReturnValue('key-1');
});

afterEach(() => {
  cleanup();
});

describe('ImportScreen', () => {
  it('blocks the form and explains why without the permission', () => {
    render(<ImportScreen workspaceId="ws-1" canWrite={false} />);

    expect(screen.getByText('You do not have permission to import recipes.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Recipe file').disabled).toBe(true);
    const upload = screen.getByRole<HTMLButtonElement>('button', { name: 'Upload and preview' });
    expect(upload.disabled).toBe(true);
  });

  it.each([
    [403, 'You do not have permission to import recipes.'],
    [500, 'The import failed.'],
  ])('shows a readable message for HTTP %i', async (status, message) => {
    api.createImport.mockRejectedValue(new ApiError(status, null));
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText(message)).toBeTruthy();
  });

  it('renders the idle state with the format select and the file input', () => {
    renderScreen();

    expect(screenState()).toBe('idle');
    expect((screen.getByLabelText('File format') as HTMLSelectElement).value).toBe('BeerXML');
    expect(screen.getByLabelText('Recipe file')).toBeTruthy();
    expect(screen.queryByTestId('import-preview')).toBeNull();
  });

  it('updates the selected format', () => {
    renderScreen();

    const select = screen.getByLabelText('File format') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'Brewfather' } });

    expect(select.value).toBe('Brewfather');
  });

  it('uploads the selected file and shows the preview', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    const file = chooseFile();
    submit();

    expect(await screen.findByText('Saison Dupont')).toBeTruthy();
    expect(api.createImport).toHaveBeenCalledWith(
      'ws-1',
      { format: 'BeerXML', file, sourceName: 'recipe.xml' },
      'key-1',
    );
    expect(screenState()).toBe('preview');
  });

  it('shows the uploading state while the request is in flight', async () => {
    api.createImport.mockReturnValue(new Promise(() => {}));
    renderScreen();

    chooseFile();
    submit();

    await waitFor(() => expect(screenState()).toBe('uploading'));
    expect(screen.getByRole('status').textContent).toBe('Uploading…');
  });

  it('lists the import warnings with the reason reported by the server', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText('unknown fermentable: Mystery malt')).toBeTruthy();
  });

  it('shows an empty message without import warnings', async () => {
    api.createImport.mockResolvedValue({
      ...preview,
      warnings: [],
      recipes: preview.recipes.map((recipe) => ({ ...recipe, warnings: [] })),
    });
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText('No import warnings.')).toBeTruthy();
  });

  it('applies the import and shows the done state', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockResolvedValue({
      import_id: 'imp-1',
      equipment_ids: [],
      mapping_decisions: {},
      recipes: [
        { index: 0, recipe_id: 'r-1', version_id: 'v-1', name: 'Saison Dupont', source: {} },
      ],
    });
    renderScreen();

    chooseFile();
    submit();
    fireEvent.click(await screen.findByTestId('import-apply'));

    await waitFor(() => expect(screenState()).toBe('done'));
    expect(api.applyImport).toHaveBeenCalledWith('ws-1', 'imp-1', 'key-1', {});
    expect(screen.getByText(/Import complete\./)).toBeTruthy();
  });

  it('shows the applying state while the apply request is in flight', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockReturnValue(new Promise(() => {}));
    renderScreen();

    chooseFile();
    submit();
    fireEvent.click(await screen.findByTestId('import-apply'));

    await waitFor(() => expect(screenState()).toBe('applying'));
    expect(screen.getByRole('status').textContent).toBe('Applying…');
  });

  it('applies with the chosen equipment and shows the figures of the file', async () => {
    listEquipment.mockResolvedValue({ items: [{ id: 'eq-1', name: 'Grainfather G30' }] });
    api.createImport.mockResolvedValue({
      ...preview,
      recipes: [{ ...preview.recipes[0]!, source: { og_sg: 1.065, ibu: 45 } }],
    });
    api.applyImport.mockResolvedValue({ recipes: [] });
    renderScreen();

    chooseFile();
    submit();
    fireEvent.change(await screen.findByLabelText('Target equipment'), {
      target: { value: 'eq-1' },
    });
    expect(screen.getByText('Source file: OG 1.065 · IBU 45')).toBeTruthy();
    expect(screen.getByText(/They are not scaled/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('import-apply'));

    await waitFor(() => expect(api.applyImport).toHaveBeenCalled());
    expect(api.applyImport.mock.calls[0]?.[3]).toEqual({
      recipes: [{ index: 0, equipment_id: 'eq-1', ingredients: [] }],
    });
  });

  it('shows the error state when applying fails and keeps the preview', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockRejectedValue(new Error('Apply failed'));
    renderScreen();

    chooseFile();
    submit();
    fireEvent.click(await screen.findByTestId('import-apply'));

    expect(await screen.findByText('Apply failed')).toBeTruthy();
    expect(screenState()).toBe('error');
    expect(screen.getByTestId('import-preview')).toBeTruthy();
  });

  it('shows the error state when the upload fails and retries it', async () => {
    api.createImport.mockRejectedValueOnce(new Error('Server said no'));
    api.createImport.mockResolvedValueOnce(preview);
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText('Server said no')).toBeTruthy();
    expect(screenState()).toBe('error');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Saison Dupont')).toBeTruthy();
    expect(api.createImport).toHaveBeenCalledTimes(2);
  });

  it('clears the previous preview when a new upload fails', async () => {
    api.createImport.mockResolvedValueOnce(preview);
    api.createImport.mockRejectedValueOnce(new Error('Second upload failed'));
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');

    submit();

    expect(await screen.findByText('Second upload failed')).toBeTruthy();
    expect(screenState()).toBe('error');
    expect(screen.queryByTestId('import-preview')).toBeNull();
  });

  it('retries the failed upload instead of applying an old preview', async () => {
    api.createImport.mockResolvedValueOnce(preview);
    api.createImport.mockRejectedValueOnce(new Error('Second upload failed'));
    api.createImport.mockResolvedValueOnce(preview);
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');

    submit();
    await screen.findByText('Second upload failed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(api.createImport).toHaveBeenCalledTimes(3));
    expect(api.applyImport).not.toHaveBeenCalled();
  });

  it('clears the preview when the format changes', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');

    fireEvent.change(screen.getByLabelText('File format'), { target: { value: 'Brewfather' } });

    expect(screenState()).toBe('idle');
    expect(screen.queryByTestId('import-preview')).toBeNull();
  });

  it('asks for a file when the form is submitted without one', () => {
    renderScreen();

    submit();

    expect(screen.getByText('Please choose a file.')).toBeTruthy();
    expect(screenState()).toBe('error');
    expect(api.createImport).not.toHaveBeenCalled();
  });

  it('resets back to the idle state from the preview', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');

    fireEvent.click(screen.getByRole('button', { name: 'New file' }));

    expect(screenState()).toBe('idle');
    expect(screen.queryByTestId('import-preview')).toBeNull();
  });
});
