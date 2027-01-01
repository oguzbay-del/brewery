import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../../api/errors';
import { PaperTransfer, type PaperTransferLabels } from './PaperTransfer';
import type { PaperStep } from './api';

const labels: PaperTransferLabels = {
  title: 'Paper transfer',
  loading: 'Loading',
  error: 'Load failed',
  denied: 'Access denied',
  empty: 'No steps',
  retry: 'Retry',
  step: 'Step',
  planned: 'Planned',
  started: 'Started',
  ended: 'Ended',
  status: 'Status',
  save: 'Save',
  readOnly: 'Read only',
  actionError: 'Save failed',
  stale: 'Data changed',
  invalidRange: 'End must not be before start',
  reason: 'Reason',
  reasonRequired: 'Write the reason',
  unknownStatus: 'Unknown',
  statuses: { pending: 'Pending', running: 'Running', done: 'Done', skipped: 'Skipped' },
};

const step: PaperStep = {
  id: 'step-1',
  batch_id: 'batch-1',
  position: 0,
  kind: 'boil',
  name: 'Boil',
  planned_start_at: null,
  planned_end_at: null,
  actual_start_at: null,
  actual_end_at: null,
  status: 'pending',
  input_source: null,
  version: 1,
};

describe('PaperTransfer', () => {
  it('sends paper-sourced timestamps and the current ETag version', async () => {
    const listSteps = vi.fn().mockResolvedValue({ items: [step], next_cursor: null });
    const updateStep = vi.fn().mockResolvedValue({
      ...step,
      status: 'done',
      version: 2,
      input_source: 'paper',
    });
    render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );

    fireEvent.change(await screen.findByLabelText('Started: Boil'), {
      target: { value: '2026-12-01T10:00' },
    });
    fireEvent.change(screen.getByLabelText('Ended: Boil'), {
      target: { value: '2026-12-01T11:07' },
    });
    fireEvent.change(screen.getByLabelText('Status: Boil'), {
      target: { value: 'done' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save: Boil' }));

    await waitFor(() =>
      expect(updateStep).toHaveBeenCalledWith('workspace', 'batch', step, {
        actual_start_at: expect.stringMatching(/^2026-12-01T10:00:00.000Z$/),
        actual_end_at: expect.stringMatching(/^2026-12-01T11:07:00.000Z$/),
        status: 'done',
      }),
    );
  });

  it('blocks an invalid time range and does not write in read-only mode', async () => {
    const listSteps = vi.fn().mockResolvedValue({ items: [step], next_cursor: null });
    const updateStep = vi.fn();
    render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );
    fireEvent.change(await screen.findByLabelText('Started: Boil'), {
      target: { value: '2026-12-01T12:00' },
    });
    fireEvent.change(screen.getByLabelText('Ended: Boil'), {
      target: { value: '2026-12-01T11:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save: Boil' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(labels.invalidRange);
    expect(updateStep).not.toHaveBeenCalled();

    render(
      <PaperTransfer
        workspaceId="workspace-2"
        batchId="batch"
        canRecord={false}
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );
    expect(await screen.findByText(labels.readOnly)).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Save: Boil' })[1]).toBeDisabled();
  });

  it('asks for a reason on a completed batch and sends it with the next save', async () => {
    const listSteps = vi.fn().mockResolvedValue({ items: [step], next_cursor: null });
    const problem = {
      code: 'validation_failed',
      errors: [{ field: '/reason', code: 'required' }],
    } as unknown as ConstructorParameters<typeof ApiError>[1];
    const updateStep = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(422, problem))
      .mockResolvedValue({ ...step, version: 2 });
    render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );

    expect(screen.queryByLabelText(labels.reason)).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Save: Boil' }));
    fireEvent.change(await screen.findByLabelText(labels.reason), {
      target: { value: ' Wrong time ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save: Boil' }));

    await waitFor(() => expect(updateStep).toHaveBeenCalledTimes(2));
    expect(updateStep.mock.calls[1]?.[3]).toMatchObject({ reason: 'Wrong time' });
  });

  it('shows an explicit retry after a stale version response', async () => {
    const listSteps = vi.fn().mockResolvedValue({ items: [step], next_cursor: null });
    const updateStep = vi.fn().mockRejectedValue(new StaleVersionError(412, null));
    render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Save: Boil' }));
    expect(await screen.findByText(labels.stale)).toBeVisible();
    expect(screen.getByRole('button', { name: labels.retry })).toBeEnabled();
  });

  it('keeps the uploaded scan when the steps are read again', async () => {
    const listSteps = vi
      .fn()
      .mockResolvedValueOnce({ items: [step], next_cursor: null })
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue({ items: [step], next_cursor: null });
    const updateStep = vi.fn().mockRejectedValue(new StaleVersionError(412, null));
    const scanCallbacks = {
      create: vi.fn().mockResolvedValue({
        document: { id: 'doc-1' },
        upload: { method: 'PUT', url: '/o', headers: {}, expires_at: '2999-01-01T00:00:00Z' },
      }),
      put: vi.fn().mockResolvedValue(undefined),
      complete: vi.fn().mockResolvedValue({ id: 'doc-1' }),
    };
    const fileCallbacks = {
      list: vi.fn().mockResolvedValue({ items: [], next_cursor: null }),
      download: vi.fn(),
    };
    render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
        scanCallbacks={scanCallbacks}
        fileCallbacks={fileCallbacks}
      />,
    );

    const save = await screen.findByRole('button', { name: 'Save: Boil' });
    fireEvent.change(screen.getByLabelText('Choose a file'), {
      target: { files: [new File(['abc'], 'sheet.jpg', { type: 'image/jpeg' })] },
    });
    expect(await screen.findByText(/The scan is added to the batch/)).toBeInTheDocument();
    // The list of scans reads the server again after the upload.
    await vi.waitFor(() => expect(fileCallbacks.list).toHaveBeenCalledTimes(2));

    fireEvent.click(save);
    await screen.findByText(labels.stale);
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));
    expect(await screen.findByText(labels.error)).toBeVisible();
    expect(screen.getByText(/The scan is added to the batch/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));
    await screen.findByRole('button', { name: 'Save: Boil' });
    expect(screen.getByText(/The scan is added to the batch/)).toBeInTheDocument();
  });

  it('formats planned data and clears stale UI state after the batch changes', async () => {
    const listSteps = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ ...step, planned_start_at: '2026-12-01T10:00:00.000Z' }],
        next_cursor: null,
      })
      .mockResolvedValueOnce({ items: [step], next_cursor: null });
    const updateStep = vi.fn().mockRejectedValue(new StaleVersionError(412, null));
    const view = render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="old"
        canRecord
        labels={labels}
        locale="en-GB"
        callbacks={{ listSteps, updateStep }}
      />,
    );

    expect(await screen.findByText(/1 Dec 2026/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save: Boil' }));
    expect(await screen.findByText(labels.stale)).toBeVisible();

    view.rerender(
      <PaperTransfer
        workspaceId="workspace"
        batchId="new"
        canRecord
        labels={labels}
        locale="en-GB"
        callbacks={{ listSteps, updateStep }}
      />,
    );

    await waitFor(() => expect(screen.queryByText(labels.stale)).toBeNull());
    expect(await screen.findByText('—')).toBeVisible();
  });

  it('ignores a failed save from a different batch', async () => {
    let rejectFirst!: (error: Error) => void;
    const firstSave = new Promise<PaperStep>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const secondSave = new Promise<PaperStep>(() => undefined);
    const listSteps = vi
      .fn()
      .mockImplementation((_workspaceId: string, batchId: string) =>
        Promise.resolve({ items: [{ ...step, batch_id: batchId }], next_cursor: null }),
      );
    const updateStep = vi
      .fn()
      .mockImplementation((_workspaceId: string, batchId: string) =>
        batchId === 'batch-a' ? firstSave : secondSave,
      );
    const view = render(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch-a"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Save: Boil' }));
    await waitFor(() => expect(updateStep).toHaveBeenCalledTimes(1));
    view.rerender(
      <PaperTransfer
        workspaceId="workspace"
        batchId="batch-b"
        canRecord
        labels={labels}
        callbacks={{ listSteps, updateStep }}
      />,
    );

    const secondButton = await screen.findByRole('button', { name: 'Save: Boil' });
    fireEvent.click(secondButton);
    await waitFor(() => expect(updateStep).toHaveBeenCalledTimes(2));
    expect(secondButton).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      rejectFirst(new Error('Batch A failed'));
      await firstSave.catch(() => undefined);
    });

    expect(screen.queryByText(labels.actionError)).toBeNull();
    expect(secondButton).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByLabelText('Started: Boil')).toBeDisabled();
  });
});
