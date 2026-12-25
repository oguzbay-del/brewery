import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import {
  createFolder,
  deleteTag,
  listFolders,
  listTags,
  updateFolder,
  type FolderPage,
  type TagPage,
} from './api';
import { OrganizationManager } from './OrganizationManager';

vi.mock('./api', () => ({
  createFolder: vi.fn(),
  createTag: vi.fn(),
  deleteFolder: vi.fn(),
  deleteTag: vi.fn(),
  listFolders: vi.fn(),
  listTags: vi.fn(),
  updateFolder: vi.fn(),
  updateTag: vi.fn(),
}));

function setup() {
  const onChanged = vi.fn();
  render(<OrganizationManager workspaceId="w" onChanged={onChanged} />);
  fireEvent.click(screen.getByRole('button', { name: 'Folders and tags' }));
  return onChanged;
}

describe('OrganizationManager', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('demleme.locale', 'en');
    vi.mocked(listFolders).mockResolvedValue({
      items: [{ id: 'f1', name: 'Ales', version: 2 }],
    } as FolderPage);
    vi.mocked(listTags).mockResolvedValue({
      items: [{ id: 't1', name: 'summer', version: 1 }],
    } as TagPage);
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('adds a folder', async () => {
    vi.mocked(createFolder).mockResolvedValue({} as never);
    const onChanged = setup();
    fireEvent.change(await screen.findByRole('textbox', { name: 'New folder' }), {
      target: { value: ' Lagers ' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]!);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(createFolder).toHaveBeenCalledWith('w', { name: 'Lagers' }, expect.any(String));
  });

  it('renames a folder with its version', async () => {
    vi.mocked(updateFolder).mockResolvedValue({} as never);
    setup();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name: Ales' }), {
      target: { value: 'Ale' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save name' })[0]!);
    await waitFor(() =>
      expect(updateFolder).toHaveBeenCalledWith('w', 'f1', { name: 'Ale' }, '"2"'),
    );
  });

  it('deletes a tag only after a second click', async () => {
    vi.mocked(deleteTag).mockResolvedValue(undefined);
    setup();
    await screen.findByRole('textbox', { name: 'Name: summer' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]!);
    expect(deleteTag).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(deleteTag).toHaveBeenCalledWith('w', 't1', '"1"'));
  });

  it.each([
    [412, 'stale_version', 'The list changed'],
    [409, 'folder_not_empty', 'not empty'],
    [409, 'already_exists', 'exists already'],
  ])('explains a %i %s answer', async (status, code, text) => {
    vi.mocked(createFolder).mockRejectedValue(
      new ApiError(status, { code: 'conflict', errors: [{ field: '/id', code }] } as never),
    );
    setup();
    fireEvent.change(await screen.findByRole('textbox', { name: 'New folder' }), {
      target: { value: 'Mead' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]!);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('offers a new attempt when the list does not load', async () => {
    vi.mocked(listTags).mockRejectedValueOnce(new ApiError(500, null));
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('textbox', { name: 'Name: Ales' })).toBeVisible();
  });

  it('shows why a change was refused', async () => {
    vi.mocked(createFolder).mockRejectedValue(new ApiError(403, null));
    const onChanged = setup();
    fireEvent.change(await screen.findByRole('textbox', { name: 'New folder' }), {
      target: { value: 'Mead' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]!);
    expect(await screen.findByRole('alert')).toHaveTextContent('permission');
    expect(onChanged).not.toHaveBeenCalled();
  });
});
