import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { StoredFiles, type StoredFilesCallbacks } from './StoredFiles';
import type { StoredFileSource } from './storedFilesApi';
import { storedFilesText } from './text';

const text = storedFilesText(resolveLocale());
const photo = {
  id: 'a1',
  content_type: 'image/jpeg',
  created_at: '2026-12-01T10:00:00Z',
  caption: 'Glass',
};

function show(calls: Partial<StoredFilesCallbacks>, source: StoredFileSource = 'attachments') {
  const callbacks = {
    list: vi.fn().mockResolvedValue({ items: [photo], next_cursor: null }),
    download: vi.fn(),
    ...calls,
  };
  render(
    <StoredFiles
      workspaceId="w"
      batchId="b1"
      source={source}
      headingLevel={2}
      callbacks={callbacks}
    />,
  );
  return callbacks;
}

const showButton = () => screen.findByRole('button', { name: new RegExp(`^${text.show}: `) });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:file');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => cleanup());

describe('StoredFiles', () => {
  it('lists the photos, and downloads one only when the user opens it', async () => {
    const calls = show({
      download: vi.fn().mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' })),
    });
    const button = await showButton();
    expect(calls.list).toHaveBeenCalledWith(
      'w',
      'attachments',
      'b1',
      null,
      expect.any(AbortSignal),
    );
    expect(calls.download).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByRole('img', { name: /^Glass/ })).toHaveAttribute('src', 'blob:file');
    expect(calls.download).toHaveBeenCalledWith('w', 'attachments', 'a1', expect.any(AbortSignal));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${text.hide}: `) }));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
  });

  it('gives a PDF scan as a download, not as a page', async () => {
    show(
      {
        list: vi.fn().mockResolvedValue({ items: [{ ...photo, caption: undefined }] }),
        download: vi.fn().mockResolvedValue(new Blob(['x'], { type: 'application/pdf' })),
      },
      'scanned-documents',
    );
    expect(await screen.findByRole('heading', { name: text.scansTitle })).toBeInTheDocument();
    fireEvent.click(await showButton());
    expect(await screen.findByText(text.noPreview)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: new RegExp(`^${text.download}: ${text.scan}`) });
    expect(link).toHaveAttribute('download', 'a1.pdf');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows an error for a failed download and lets the user try again', async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error('expired'))
      .mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    show({ download });
    fireEvent.click(await showButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(text.openError);
    fireEvent.click(await showButton());
    expect(await screen.findByRole('img')).toBeInTheDocument();
  });

  it('adds the next page', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ items: [photo], next_cursor: 'c2' })
      .mockResolvedValueOnce({ items: [{ ...photo, id: 'a2', caption: 'Tank' }] });
    show({ list });
    fireEvent.click(await screen.findByRole('button', { name: text.more }));
    expect(await screen.findByText(/^Tank/)).toBeInTheDocument();
    expect(screen.getByText(/^Glass/)).toBeInTheDocument();
    expect(list.mock.calls[1]?.[3]).toBe('c2');
    expect(screen.queryByRole('button', { name: text.more })).not.toBeInTheDocument();
  });

  it('shows the empty, error and no permission states', async () => {
    show({ list: vi.fn().mockResolvedValue({ items: [] }) });
    expect(await screen.findByText(text.photosEmpty)).toBeInTheDocument();
    cleanup();
    const list = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new ApiError(403, null));
    show({ list });
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    await waitFor(() => expect(screen.getByText(text.denied)).toBeInTheDocument());
  });
});
