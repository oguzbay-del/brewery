import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import StartBatchForm, { type StartBatchLabels } from './StartBatchForm';

const api = vi.hoisted(() => ({ listVersions: vi.fn(), createBatch: vi.fn() }));
vi.mock('./api', () => api);

const labels: StartBatchLabels = {
  title: 'Start batch',
  version: 'Version',
  versionNumber: (number) => `Version ${number}`,
  name: 'Name',
  plannedDate: 'Date',
  targetVolume: 'Volume',
  invalidVolume: 'Invalid volume',
  create: 'Create',
  retry: 'Retry',
  loading: 'Loading',
  empty: 'No approved versions',
  loadError: 'Load failed',
  denied: 'Denied',
  readOnly: 'Read only',
  conflict: 'Conflict',
  workCommitted: 'Find the created batch before you retry.',
  error: 'Error',
  submitting: 'Submitting',
  created: 'Created',
};

const approved = { id: 'approved', number: 2, status: 'approved' };
const draft = { id: 'draft', number: 3, status: 'draft' };
const onCreated = vi.fn();

function show(canWrite = true) {
  return render(
    <StartBatchForm
      workspaceId="workspace"
      recipeId="recipe"
      canWrite={canWrite}
      labels={labels}
      onCreated={onCreated}
    />,
  );
}

beforeEach(() => {
  api.listVersions.mockReset().mockResolvedValue([draft, approved]);
  api.createBatch.mockReset();
  onCreated.mockReset();
});
afterEach(cleanup);

describe('StartBatchForm', () => {
  it('gives each form control an accessible name', async () => {
    show();
    expect(await screen.findByRole('combobox', { name: 'Version' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toHaveAccessibleName('Date');
    expect(screen.getByRole('spinbutton', { name: 'Volume' })).toBeInTheDocument();
  });

  it('only offers approved versions and submits the real inputs', async () => {
    const batch = { id: 'batch' };
    api.createBatch.mockResolvedValue(batch);
    show();
    expect(await screen.findByRole('option', { name: 'Version 2' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Version 3' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' IPA ' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '20' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create' }).closest('form')!);
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(batch));
    expect(api.createBatch).toHaveBeenCalledWith(
      'workspace',
      {
        recipe_version_id: 'approved',
        name: 'IPA',
        planned_date: '2026-12-01',
        target_volume_l: 20,
      },
      expect.any(String),
    );
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });

  it('does not allow a draft or an empty approved list to be submitted', async () => {
    api.listVersions.mockResolvedValue([draft]);
    show();
    expect(await screen.findByText('No approved versions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create' })).not.toBeInTheDocument();
    expect(api.createBatch).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions and retries the same intent', async () => {
    let reject!: (error: Error) => void;
    api.createBatch.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    api.createBatch.mockResolvedValueOnce({ id: 'batch' });
    show();
    const button = await screen.findByRole('button', { name: 'Create' });
    const form = button.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.createBatch).toHaveBeenCalledTimes(1);
    reject(new Error('network'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(2));
    expect(api.createBatch.mock.calls[1]).toEqual(api.createBatch.mock.calls[0]);
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
  });

  it('announces submission and disables controls until the request completes', async () => {
    const batch = { id: 'batch' };
    let resolveBatch!: (result: typeof batch) => void;
    api.createBatch.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveBatch = resolve;
      }),
    );
    show();
    const submit = await screen.findByRole('button', { name: 'Create' });
    fireEvent.click(submit);
    expect(await screen.findByRole('status', { name: 'Submitting' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Version' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled();
    expect(screen.getByLabelText('Date')).toBeDisabled();
    expect(screen.getByRole('spinbutton', { name: 'Volume' })).toBeDisabled();
    expect(submit).toBeDisabled();

    await act(async () => resolveBatch(batch));
    expect(screen.getByRole('status', { name: 'Created' })).toBeInTheDocument();
  });

  it('retains the intent on an in-progress conflict', async () => {
    api.createBatch.mockRejectedValueOnce(new ApiError(409, null));
    api.createBatch.mockResolvedValueOnce({ id: 'batch' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Conflict')).toBeInTheDocument();
    expect(screen.getByLabelText('Version')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(2));
    expect(api.createBatch.mock.calls[1]).toEqual(api.createBatch.mock.calls[0]);
  });

  it('reloads versions after the server rejects an unapproved version', async () => {
    api.createBatch.mockRejectedValueOnce(
      new ApiError(409, {
        code: 'conflict',
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        request_id: 'request',
        errors: [{ field: '/recipe_version_id', code: 'version_not_approved' }],
      }),
    );
    api.listVersions.mockResolvedValueOnce([approved]).mockResolvedValueOnce([draft]);
    show();
    const button = await screen.findByRole('button', { name: 'Create' });
    const form = button.closest('form')!;
    fireEvent.click(button);
    await screen.findByText('Conflict');
    fireEvent.submit(form);
    expect(api.createBatch).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No approved versions')).toBeInTheDocument();
    expect(api.createBatch).toHaveBeenCalledTimes(1);
  });

  it('does not retry a committed request with a lost response', async () => {
    api.createBatch.mockRejectedValueOnce(
      new ApiError(409, {
        code: 'conflict',
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        errors: [{ field: 'Idempotency-Key', code: 'work_already_committed' }],
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Find the created batch before you retry.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('button', { name: 'Create' }).closest('form')!);
    expect(api.createBatch).toHaveBeenCalledTimes(1);
  });

  it('blocks read-only users and displays access errors', async () => {
    const view = show(false);
    expect(await screen.findByText('Read only')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Create' })).toBeDisabled();
    view.unmount();
    api.listVersions.mockRejectedValueOnce(new ApiError(403, null));
    show();
    expect(await screen.findByText('Denied')).toBeInTheDocument();
    expect(api.createBatch).not.toHaveBeenCalled();
  });

  it('retries a failed version load', async () => {
    api.listVersions.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce([approved]);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('option', { name: 'Version 2' })).toBeInTheDocument();
  });

  it('rejects zero volume without a request', async () => {
    show();
    await screen.findByRole('option', { name: 'Version 2' });
    const volume = screen.getByLabelText('Volume');
    fireEvent.change(volume, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    const volumeError = screen.getByText('Invalid volume');
    expect(volume).toHaveAttribute('aria-invalid', 'true');
    expect(volume).toHaveAttribute('aria-describedby', volumeError.id);
    expect(volumeError.id).toContain('volume-error');
    expect(api.createBatch).not.toHaveBeenCalled();

    fireEvent.change(volume, { target: { value: '20' } });
    expect(volume).toHaveAttribute('aria-invalid', 'false');
    expect(volume).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText('Invalid volume')).not.toBeInTheDocument();
  });

  it('ignores a stale version load after the workspace changes', async () => {
    const stale = { id: 'stale', number: 1, status: 'approved' };
    let resolveStale!: (versions: typeof approved[]) => void;
    api.listVersions
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
      )
      .mockResolvedValueOnce([approved]);
    const view = render(
      <StartBatchForm
        workspaceId="workspace-a"
        recipeId="recipe"
        canWrite
        labels={labels}
        onCreated={onCreated}
      />,
    );
    view.rerender(
      <StartBatchForm
        workspaceId="workspace-b"
        recipeId="recipe"
        canWrite
        labels={labels}
        onCreated={onCreated}
      />,
    );
    expect(await screen.findByRole('option', { name: 'Version 2' })).toBeInTheDocument();

    await act(async () => resolveStale([stale]));
    expect(screen.queryByRole('option', { name: 'Version 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Version 2' })).toBeInTheDocument();
  });

  it('allows correction after a validation response', async () => {
    api.createBatch.mockRejectedValueOnce(
      new ApiError(422, {
        code: 'validation_failed',
        type: '/errors/validation_failed',
        title: 'Invalid',
        status: 422,
      }),
    );
    api.createBatch.mockResolvedValueOnce({ id: 'batch' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Error')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(2));
    expect(api.createBatch.mock.calls[1]?.[1]).toEqual({
      recipe_version_id: 'approved',
      name: 'New name',
    });
    expect(api.createBatch.mock.calls[1]?.[2]).not.toBe(api.createBatch.mock.calls[0]?.[2]);
  });
});
