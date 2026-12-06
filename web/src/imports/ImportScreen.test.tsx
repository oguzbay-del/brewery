import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('./api', () => api);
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
      source: { 'Recipe Name': 'Saison Dupont', Style: 'Saison' },
      lines: [1, 1, 1, 0],
      warnings: ['unknown fermentable: Mystery malt'],
    },
  ],
  equipment: ['Test kettle'],
  warnings: [],
};

const applyResult = {
  import_id: 'imp-1',
  equipment_ids: [],
  mapping_decisions: {},
  recipes: [{ index: 0, recipe_id: 'r-1', version_id: 'v-1', name: 'Saison Dupont', source: {} }],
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

function confirmMapping() {
  fireEvent.click(screen.getByTestId('import-confirm-mapping'));
}

function screenState() {
  return screen.getByTestId('import-screen').dataset.state;
}

beforeEach(() => {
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

  it('shows a mapping row for each source column', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText('Recipe Name')).toBeTruthy();
    expect((screen.getByLabelText('Map Recipe Name') as HTMLSelectElement).value).toBe('name');
    expect((screen.getByLabelText('Map Style') as HTMLSelectElement).value).toBe('style');
  });

  it('does not apply until the user confirms the mapping', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');

    const applyButton = screen.getByTestId('import-apply') as HTMLButtonElement;
    expect(applyButton.disabled).toBe(true);

    confirmMapping();
    expect(applyButton.disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('Map Style'), {
      target: { value: 'equipment' },
    });
    expect(applyButton.disabled).toBe(true);
  });

  it('shows the uploading state while the request is in flight', async () => {
    api.createImport.mockReturnValue(new Promise(() => {}));
    renderScreen();

    chooseFile();
    submit();

    await waitFor(() => expect(screenState()).toBe('uploading'));
    expect(screen.getByRole('status').textContent).toBe('Uploading…');
  });

  it('lists the unmatched lines with the reason reported by the server', async () => {
    api.createImport.mockResolvedValue(preview);
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText('unknown fermentable: Mystery malt')).toBeTruthy();
  });

  it('shows an empty message when nothing is unmatched', async () => {
    api.createImport.mockResolvedValue({
      ...preview,
      warnings: [],
      recipes: preview.recipes.map((recipe) => ({ ...recipe, warnings: [] })),
    });
    renderScreen();

    chooseFile();
    submit();

    expect(await screen.findByText('No unmatched lines.')).toBeTruthy();
  });

  it('applies the import with the confirmed mapping and shows the done state', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockResolvedValue(applyResult);
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');
    confirmMapping();
    fireEvent.click(screen.getByTestId('import-apply'));

    await waitFor(() => expect(screenState()).toBe('done'));
    expect(api.applyImport).toHaveBeenCalledWith(
      'ws-1',
      'imp-1',
      { 'Recipe Name': 'name', Style: 'style' },
      'key-1',
    );
    expect(screen.getByText(/Import complete\./)).toBeTruthy();
  });

  it('sends a changed mapping when the user applies the import', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockResolvedValue(applyResult);
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');

    fireEvent.change(screen.getByLabelText('Map Style'), {
      target: { value: 'equipment' },
    });
    confirmMapping();
    fireEvent.click(screen.getByTestId('import-apply'));

    await waitFor(() => expect(screenState()).toBe('done'));
    expect(api.applyImport).toHaveBeenCalledWith(
      'ws-1',
      'imp-1',
      { 'Recipe Name': 'name', Style: 'equipment' },
      'key-1',
    );
  });

  it('shows the applying state while the apply request is in flight', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockReturnValue(new Promise(() => {}));
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');
    confirmMapping();
    fireEvent.click(screen.getByTestId('import-apply'));

    await waitFor(() => expect(screenState()).toBe('applying'));
    expect(screen.getByRole('status').textContent).toBe('Applying…');
  });

  it('shows the error state when applying fails and keeps the preview', async () => {
    api.createImport.mockResolvedValue(preview);
    api.applyImport.mockRejectedValue(new Error('Apply failed'));
    renderScreen();

    chooseFile();
    submit();
    await screen.findByText('Saison Dupont');
    confirmMapping();
    fireEvent.click(screen.getByTestId('import-apply'));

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
