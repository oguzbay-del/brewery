import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { createVesselTransfer, listVessels, type VesselList, type VesselTransfer } from './api';
import { E39Route } from './E39Route';
import { e39Text } from './text';

vi.mock('./api');

const list = vi.mocked(listVessels);
const move = vi.mocked(createVesselTransfer);
const text = e39Text();
const date = '2026-12-21T14:00:00Z';
const tankA = { id: 'a', name: 'Tank A', created_at: date, updated_at: date, version: 1 };
const tankB = { id: 'b', name: 'Tank B', created_at: date, updated_at: date, version: 1 };
const page: VesselList = { items: [tankA, tankB], next_cursor: null };
const result: VesselTransfer = {
  transfer_id: 'transfer-1',
  source: { vessel_id: 'a', remaining_volume_l: 10 },
  target: { vessel_id: 'b', batch_ids: ['batch-1'], volume_l: 5 },
};

function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

async function fill() {
  await screen.findByRole('button', { name: text.submit });
  choose(text.sourceLabel, 'Tank A');
  choose(text.destinationLabel, 'Tank B');
  fireEvent.change(screen.getByRole('textbox', { name: text.volumeLabel }), {
    target: { value: '5,5' },
  });
}

describe('E39Route', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(cleanup);

  it('loads subsequent vessel pages and submits the real two-vessel transfer and refreshes', async () => {
    list
      .mockResolvedValueOnce({ items: [tankA], next_cursor: 'next' })
      .mockResolvedValueOnce({ items: [tankB], next_cursor: null })
      .mockResolvedValueOnce(page);
    move.mockResolvedValueOnce(result);
    render(<E39Route workspaceId="w" />);
    expect(screen.getByText(text.loadingTitle)).toBeVisible();
    await fill();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(text.successTitle)).toBeVisible();
    expect(move).toHaveBeenCalledExactlyOnceWith(
      'w',
      'a',
      {
        kind: 'transfer',
        target_vessel_id: 'b',
        volume_l: 5.5,
        note: undefined,
        occurred_at: expect.any(String),
      },
      { idempotencyKey: expect.any(String), signal: expect.any(AbortSignal) },
    );
    expect(list.mock.calls[1]?.[2]).toBe('next');
    expect(list).toHaveBeenCalledTimes(3);
    expect(await screen.findByRole('button', { name: text.submit })).toBeDisabled();
  });

  it('offers single-destination split but not merge, and renders the 422 server detail', async () => {
    list.mockResolvedValue(page);
    move.mockRejectedValueOnce(
      new ApiError(422, {
        type: '/errors/validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'validation_failed',
        errors: [{ field: '/volume_l', code: 'split_needs_remaining_volume' }],
      }),
    );
    render(<E39Route workspaceId="w" />);
    await screen.findByRole('button', { name: text.submit });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.modeLabel) }));
    expect(screen.queryByRole('option', { name: text.modeOptions.merge })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: text.modeOptions.split }));
    expect(screen.queryByText(text.secondDestinationLabel)).not.toBeInTheDocument();
    await fill();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(/A split must leave liquid in the source tank\./)).toBeVisible();
    expect(move.mock.calls[0]?.[2]).toMatchObject({ kind: 'split', target_vessel_id: 'b' });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a lost response', new Error('network')],
    [
      'an idempotency in-progress response',
      new ApiError(409, {
        type: '/errors/idempotency_in_progress',
        title: 'In progress',
        status: 409,
        code: 'idempotency_in_progress',
      }),
    ],
  ])('locks the form and reuses the exact request after %s', async (_, failure) => {
    list.mockResolvedValue(page);
    move.mockRejectedValueOnce(failure).mockResolvedValueOnce(result);
    render(<E39Route workspaceId="w" />);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(text.uncertain)).toBeVisible();
    expect(screen.getByRole('button', { name: text.submit })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: text.volumeLabel })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: text.check }));
    expect(await screen.findByText(text.successTitle)).toBeVisible();
    expect(move).toHaveBeenCalledTimes(2);
    expect(move.mock.calls[0]?.slice(0, 3)).toEqual(move.mock.calls[1]?.slice(0, 3));
    expect(move.mock.calls[0]?.[3]?.idempotencyKey).toBe(move.mock.calls[1]?.[3]?.idempotencyKey);
  });

  it('shows list error and retries into the empty state', async () => {
    list
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<E39Route workspaceId="w" />);
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
  });

  it('clears old choices and ignores an obsolete lookup after switching workspace', async () => {
    let finish!: (value: VesselList) => void;
    list
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockRejectedValueOnce(new ApiError(403, null));
    const { rerender } = render(<E39Route workspaceId="old" />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    rerender(<E39Route workspaceId="new" />);
    expect(await screen.findByText(text.forbiddenTitle)).toBeVisible();
    expect(list.mock.calls[0]?.[1]?.aborted).toBe(true);
    await act(async () => {
      finish(page);
    });
    expect(screen.getByText(text.forbiddenTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.submit })).not.toBeInTheDocument();
  });
});
