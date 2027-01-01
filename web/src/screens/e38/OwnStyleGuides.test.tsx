import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  createStyle: vi.fn(),
  createStyleGuide: vi.fn(),
  deleteStyle: vi.fn(),
  deleteStyleGuide: vi.fn(),
  importStyleGuide: vi.fn(),
  updateStyle: vi.fn(),
  updateStyleGuide: vi.fn(),
}));
const lists = vi.hoisted(() => ({ listStyleGuides: vi.fn(), listGuideStyles: vi.fn() }));
vi.mock('./api', () => api);
vi.mock('../../recipes/style-comparison/api', () => lists);

import { OwnStyleGuides } from './OwnStyleGuides';

const own = { id: 'g1', name: 'House', year: 2026, source: 'user', version: 3 };
const pale = { id: 's1', guide_id: 'g1', name: 'Pale', code: 'H1', og_min_sg: 1.045, version: 2 };

const button = (name: string) => screen.getByRole('button', { name });
const type = (label: string, value: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

async function openGuide(): Promise<void> {
  render(<OwnStyleGuides workspaceId="w" canWrite />);
  fireEvent.click(await screen.findByRole('button', { name: /Style guide/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'House (2026)' }));
  await screen.findByText('Pale');
}

beforeEach(() => {
  lists.listStyleGuides.mockResolvedValue([
    { id: 'b', name: 'BJCP 2021', source: 'library', version: 1 },
    own,
  ]);
  lists.listGuideStyles.mockResolvedValue([pale]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('OwnStyleGuides', () => {
  it('creates a guide without a file and needs a name', async () => {
    lists.listStyleGuides.mockResolvedValueOnce([]);
    api.createStyleGuide.mockResolvedValue(own);
    render(<OwnStyleGuides workspaceId="w" canWrite />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create the guide' }));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(api.createStyleGuide).not.toHaveBeenCalled();

    type('Guide name', 'House');
    fireEvent.click(button('Create the guide'));
    expect(await screen.findByText('The guide is created.')).toBeInTheDocument();
    expect(api.createStyleGuide).toHaveBeenCalledWith(
      'w',
      { name: 'House', year: null },
      expect.any(String),
    );
    // The new guide is open.
    expect(await screen.findByText('Pale')).toBeInTheDocument();
  });

  it('imports a file and names the bad style of a refused file', async () => {
    api.importStyleGuide
      .mockRejectedValueOnce(
        new ApiError(422, {
          code: 'validation_failed',
          status: 422,
          errors: [{ field: '/styles/1/name', code: 'required' }],
        } as never),
      )
      .mockResolvedValueOnce({ guide: own, style_count: 2, incomplete: ['Pale'] });
    render(<OwnStyleGuides workspaceId="w" canWrite />);
    await screen.findByRole('button', { name: 'Create the guide' });
    type('Guide name', 'Club');
    const file = new File(['{"beerjson":{}}'], 'club.json');
    fireEvent.change(screen.getByLabelText('BeerJSON file (optional)'), {
      target: { files: [file] },
    });
    fireEvent.click(button('Create the guide'));
    expect(await screen.findByText(/Style 2 in the file/)).toBeInTheDocument();
    fireEvent.click(button('Create the guide'));
    expect(await screen.findByText(/Imported styles: 2\..*Pale/)).toBeInTheDocument();
    expect(api.importStyleGuide).toHaveBeenCalledWith(
      'w',
      { name: 'Club', year: null, content: '{"beerjson":{}}' },
      expect.any(String),
    );
  });

  it('changes a style with its version and shows a conflict', async () => {
    api.updateStyle.mockRejectedValueOnce(new ApiError(412, null)).mockResolvedValue(pale);
    await openGuide();
    fireEvent.click(button('Edit Pale'));
    type('Original gravity (SG), highest', '1.056');
    fireEvent.click(button('Save the style'));
    await waitFor(() =>
      expect(api.updateStyle).toHaveBeenCalledWith(
        'w',
        pale,
        expect.objectContaining({
          name: 'Pale',
          og_min_sg: 1.045,
          og_max_sg: 1.056,
          ibu_min: null,
        }),
      ),
    );
    expect(await screen.findByText(/changed elsewhere/)).toBeInTheDocument();
    fireEvent.click(button('Save the style'));
    expect(await screen.findByText('The changes are saved.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save the style' })).toBeNull();
  });

  it('adds a style, and keeps a style that a recipe uses', async () => {
    api.createStyle.mockResolvedValue(pale);
    api.deleteStyle.mockRejectedValue(new ApiError(409, null));
    await openGuide();
    fireEvent.click(button('Add a style'));
    type('Style name', 'Stout');
    fireEvent.click(button('Save the style'));
    await waitFor(() =>
      expect(api.createStyle).toHaveBeenCalledWith(
        'w',
        'g1',
        expect.objectContaining({ name: 'Stout', code: null }),
        expect.any(String),
      ),
    );
    await waitFor(() => expect(button('Delete Pale')).toBeEnabled());
    fireEvent.click(button('Delete Pale'));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findByText(/A recipe uses this style/)).toBeInTheDocument();
  });

  it('shows the guide without the actions when the user cannot edit', async () => {
    render(<OwnStyleGuides workspaceId="w" canWrite={false} />);
    expect(await screen.findByText('Pale')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Pale' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save the guide' })).toBeNull();
  });
});
