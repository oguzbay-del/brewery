import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StaleVersionError } from '../../api/errors';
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
});
