import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { listActualAmounts } from '../../quality/deviations/api';
import {
  createBatchDeviation,
  decideBatchDeviation,
  getBatchDeviations,
  updateBatchDeviation,
  type BatchDeviation,
} from './api';
import { E43Route } from './E43Route';

vi.mock('./api', () => ({
  createBatchDeviation: vi.fn(),
  decideBatchDeviation: vi.fn(),
  getBatchDeviations: vi.fn(),
  updateBatchDeviation: vi.fn(),
}));
vi.mock('../../quality/deviations/api', () => ({ listActualAmounts: vi.fn() }));

const open: BatchDeviation = {
  id: 'd1',
  kind: 'ingredient_amount',
  line_ref: 'hop:h1',
  planned: 1,
  actual: 1.08,
  percent: 8,
  status: 'open',
  opened_at: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.setItem('demleme.locale', 'en');
  vi.mocked(getBatchDeviations).mockResolvedValue({ items: [open] });
  vi.mocked(listActualAmounts).mockRejectedValue(new Error('no names'));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderRoute(canWrite = true) {
  render(<E43Route workspaceId="w" batchId="b" canRead canWrite={canWrite} />);
}

const held: BatchDeviation = {
  id: 'd2',
  kind: 'manual',
  description: 'Oxygen 62 ppb',
  severity: 'major',
  holds_batch: true,
  status: 'open',
  opened_at: '2026-12-02T10:00:00Z',
};

describe('E43Route hold', () => {
  it('opens a manual deviation, and a repeat of the same text uses the same key', async () => {
    vi.mocked(createBatchDeviation)
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce(held);
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Open a deviation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hold the batch' }));
    expect(createBatchDeviation).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Oxygen 62 ppb ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hold the batch' }));
    expect(await screen.findByText('The deviation was not opened. Try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hold the batch' }));
    expect(await screen.findByText('Batch on hold')).toBeTruthy();
    const [first, second] = vi.mocked(createBatchDeviation).mock.calls;
    expect(first![2]).toEqual({ description: 'Oxygen 62 ppb', severity: 'minor' });
    expect(second![3]).toBe(first![3]);
  });

  it('lets the quality role dispose of the batch with a reason', async () => {
    vi.mocked(getBatchDeviations).mockResolvedValue({ items: [held] });
    vi.mocked(decideBatchDeviation)
      .mockRejectedValueOnce(
        new ApiError(409, {
          code: 'conflict',
          errors: [{ field: '/decision', code: 'has_finished_lots' }],
        } as never),
      )
      .mockResolvedValueOnce({ ...held, status: 'resolved', decision: 'dispose', note: 'Sour' });
    render(<E43Route workspaceId="w" batchId="b" canRead canWrite canDecide />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decide' }));
    fireEvent.click(screen.getByRole('radio', { name: /Dispose/ }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Sour' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save the decision' }));
    expect(await screen.findByText(/has finished goods lots/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save the decision' }));
    expect(await screen.findByText('Disposed')).toBeTruthy();
    expect(decideBatchDeviation).toHaveBeenLastCalledWith('w', 'b', 'd2', {
      decision: 'dispose',
      note: 'Sour',
    });
  });

  it('tells a member without the release permission who decides', async () => {
    vi.mocked(getBatchDeviations).mockResolvedValue({ items: [held] });
    renderRoute();
    expect(await screen.findByText(/release permission makes the decision/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Decide' })).toBeNull();
  });
});

describe('E43Route', () => {
  it('shows a record and has no note form before a record is chosen', async () => {
    renderRoute();
    expect(await screen.findByText('Ingredient amount')).toBeTruthy();
    expect(screen.getByText('Hop')).toBeTruthy();
    expect(screen.getByText('+8%')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('closes a record with a note', async () => {
    vi.mocked(updateBatchDeviation).mockResolvedValue({
      ...open,
      status: 'resolved',
      note: 'Recipe updated',
    });
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close the deviation' }));
    expect(updateBatchDeviation).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Recipe updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close the deviation' }));
    expect(await screen.findByText('Resolved')).toBeTruthy();
    expect(updateBatchDeviation).toHaveBeenCalledWith('w', 'b', 'd1', {
      status: 'resolved',
      note: 'Recipe updated',
    });
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull();
  });

  it('keeps the note when the server refuses the change', async () => {
    vi.mocked(updateBatchDeviation).mockRejectedValue(new ApiError(500, null));
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'cause' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close the deviation' }));
    expect(await screen.findByText('The deviation was not closed. Try again.')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('cause');
  });

  it('has no status action without the write permission', async () => {
    renderRoute(false);
    expect(await screen.findByText('Ingredient amount')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull();
  });

  it('shows the permission state on 403 and retries after an error', async () => {
    vi.mocked(getBatchDeviations).mockRejectedValueOnce(new ApiError(500, null));
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('Ingredient amount')).toBeTruthy());
    cleanup();
    vi.mocked(getBatchDeviations).mockRejectedValue(new ApiError(403, null));
    renderRoute();
    expect(await screen.findByText('You cannot view the deviation records')).toBeTruthy();
  });
});
