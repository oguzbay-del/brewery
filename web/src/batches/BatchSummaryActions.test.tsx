import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { BatchSummaryActions, type BatchActionCallbacks } from './BatchSummaryActions';

const batch = { id: 'b1', code: 'B-0008', recipeId: 'r1', recipeVersionId: 'v1' };

function callbacks(): BatchActionCallbacks {
  return {
    create: vi.fn().mockResolvedValue({
      attachment: { id: 'a1' },
      upload: { method: 'PUT', url: 'https://files.example.com/o', headers: {} },
    }),
    put: vi.fn().mockResolvedValue(undefined),
    complete: vi.fn().mockResolvedValue({ id: 'a1' }),
    draft: vi.fn().mockResolvedValue({ id: 'v2' }),
  };
}

function refusal(status: number, code?: string): ApiError {
  return new ApiError(status, {
    type: '/errors/conflict',
    title: 'Refused',
    status,
    code: 'conflict',
    request_id: 'r',
    ...(code && { errors: [{ field: '/', code }] }),
  });
}

function show(calls: BatchActionCallbacks, canRecord = true, onPhotoSaved = vi.fn()) {
  render(
    <BatchSummaryActions
      workspaceId="w"
      batch={batch}
      canRecord={canRecord}
      onPhotoSaved={onPhotoSaved}
      callbacks={calls}
    />,
  );
}

const photo = () => new File(['abc'], 'glass.png', { type: 'image/png' });

describe('BatchSummaryActions', () => {
  it('links "brew again" to the start of a batch from the recipe', () => {
    show(callbacks(), false);

    expect(screen.getByRole('link', { name: 'Brew again' })).toHaveAttribute(
      'href',
      '#/recipes/r1/start-batch',
    );
    expect(screen.queryByLabelText('Add photo')).not.toBeInTheDocument();
  });

  it('adds a photo to the batch', async () => {
    const calls = callbacks();
    const onPhotoSaved = vi.fn();
    show(calls, true, onPhotoSaved);

    fireEvent.change(screen.getByLabelText('Add photo'), { target: { files: [photo()] } });

    expect(await screen.findByText('The photo is added to the batch')).toBeInTheDocument();
    expect(onPhotoSaved).toHaveBeenCalledTimes(1);
    expect(calls.create).toHaveBeenCalledWith(
      'w',
      expect.objectContaining({
        kind: 'photo',
        record_kind: 'batch',
        record_id: 'b1',
        content_type: 'image/png',
        size_bytes: 3,
      }),
      expect.any(String),
    );
    expect(calls.complete).toHaveBeenCalledWith('w', 'a1');
  });

  it('shows a refused type and a failed upload', async () => {
    const calls = callbacks();
    calls.put = vi.fn().mockRejectedValue(new Error('network'));
    show(calls);
    const input = screen.getByLabelText('Add photo');

    fireEvent.change(input, {
      target: { files: [new File(['a'], 'a.pdf', { type: 'application/pdf' })] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('This file type is not accepted');
    expect(calls.create).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [photo()] } });
    expect(await screen.findByText('The photo could not be uploaded')).toBeInTheDocument();
  });

  it('creates a draft from the version of the batch', async () => {
    const calls = callbacks();
    show(calls);

    fireEvent.click(screen.getByRole('button', { name: 'Create draft change' }));

    expect(await screen.findByText('A new recipe draft is created')).toBeInTheDocument();
    expect(calls.draft).toHaveBeenCalledWith(
      'w',
      'r1',
      { from_version_id: 'v1', change_note: 'After batch B-0008' },
      expect.any(String),
    );
    expect(screen.getByRole('link', { name: 'Open the recipe' })).toHaveAttribute(
      'href',
      '#/recipes/r1',
    );
  });

  it.each([
    [409, 'draft_exists', 'This recipe already has an open draft'],
    [409, 'recipe_locked', 'The recipe is locked; a draft cannot be created'],
    [403, undefined, 'You cannot edit recipes'],
    [500, undefined, 'The draft could not be created'],
  ])('explains the refusal %s %s', async (status, code, message) => {
    const calls = callbacks();
    calls.draft = vi.fn().mockRejectedValue(refusal(status, code));
    show(calls);

    fireEvent.click(screen.getByRole('button', { name: 'Create draft change' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
