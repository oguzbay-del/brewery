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
  loss_l: 0,
  transfer_id: 'transfer-1',
  source: { vessel_id: 'a', remaining_volume_l: 10 },
  target: { vessel_id: 'b', batch_ids: ['batch-1'], volume_l: 5 },
};

function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

function fillReady() {
  expect(screen.getByRole('button', { name: text.submit })).toBeVisible();
  choose(text.sourceLabel, 'Tank A');
  choose(text.destinationLabel, 'Tank B');
  fireEvent.change(screen.getByRole('textbox', { name: text.volumeLabel }), {
    target: { value: '5,5' },
  });
}

async function fill() {
  await screen.findByRole('button', { name: text.submit });
  fillReady();
}

function setLoss(value: string) {
  fireEvent.change(screen.getByRole('textbox', { name: text.lossLabel }), {
    target: { value },
  });
}

describe('E39Route', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('loads subsequent vessel pages and submits the real two-vessel transfer and refreshes', async () => {
    list
      .mockResolvedValueOnce({ items: [tankA], next_cursor: 'next' })
      .mockResolvedValueOnce({ items: [tankB], next_cursor: null })
      .mockResolvedValueOnce(page);
    move.mockResolvedValueOnce(result);
    render(<E39Route actorId="operator" workspaceId="w" />);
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

  it('offers single-destination split and renders the 422 server detail', async () => {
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
    render(<E39Route actorId="operator" workspaceId="w" />);
    await screen.findByRole('button', { name: text.submit });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.modeLabel) }));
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
    render(<E39Route actorId="operator" workspaceId="w" />);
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

  it('restores and reconciles the original pending movement after A → B → A navigation', async () => {
    list.mockResolvedValue(page);
    let finish!: (value: VesselTransfer) => void;
    move
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockResolvedValueOnce(result);
    const { rerender } = render(<E39Route actorId="operator" workspaceId="A" />);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(move).toHaveBeenCalledTimes(1);
    rerender(<E39Route actorId="operator" workspaceId="B" />);
    expect(move.mock.calls[0]?.[3]?.signal?.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: text.check })).not.toBeInTheDocument();
    rerender(<E39Route actorId="operator" workspaceId="A" />);
    expect(await screen.findByText(text.uncertain)).toBeVisible();
    expect(move).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: text.check }));
    expect(await screen.findByText(text.successTitle)).toBeVisible();
    await act(async () => {
      finish(result);
    });
    expect(move).toHaveBeenCalledTimes(2);
    expect(move.mock.calls[1]?.slice(0, 3)).toEqual(move.mock.calls[0]?.slice(0, 3));
    expect(move.mock.calls[1]?.[3]?.idempotencyKey).toBe(move.mock.calls[0]?.[3]?.idempotencyKey);
  });

  it('times out a hung POST and recognizes a committed retry without sending a new movement', async () => {
    vi.useFakeTimers();
    list.mockResolvedValue(page);
    move.mockReturnValueOnce(new Promise(() => {})).mockRejectedValueOnce(
      new ApiError(409, {
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        code: 'conflict',
        errors: [{ field: 'Idempotency-Key', code: 'work_already_committed' }],
      }),
    );
    render(<E39Route actorId="operator" workspaceId="timeout" />);
    await act(async () => {});
    fillReady();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(move.mock.calls[0]?.[3]?.signal?.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: text.check }));
    await act(async () => {});
    expect(screen.getByText(text.successTitle)).toBeVisible();
    expect(move).toHaveBeenCalledTimes(2);
    expect(move.mock.calls[1]?.[3]?.idempotencyKey).toBe(move.mock.calls[0]?.[3]?.idempotencyKey);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('never resends an expired intent and unlocks only after manual reconciliation', async () => {
    vi.useFakeTimers();
    list.mockResolvedValue(page);
    move.mockRejectedValueOnce(new Error('network'));
    render(<E39Route actorId="operator" workspaceId="expired" />);
    await act(async () => {});
    fillReady();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    await act(async () => {});
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1_000);
    fireEvent.click(screen.getByRole('button', { name: text.check }));
    expect(screen.getByText(text.expired)).toBeVisible();
    expect(move).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: text.volumeLabel })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: text.acknowledgeExpired }));
    await act(async () => {});
    expect(move).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: text.volumeLabel })).toBeEnabled();
    expect(screen.getByRole('button', { name: text.submit })).toBeDisabled();
  });

  it('merges one source tank into an occupied destination tank', async () => {
    list.mockResolvedValue(page);
    move.mockResolvedValueOnce(result);
    render(<E39Route actorId="operator" workspaceId="w" />);
    await screen.findByRole('button', { name: text.submit });
    choose(text.modeLabel, text.modeOptions.merge);
    expect(screen.queryByText(text.secondSourceLabel)).not.toBeInTheDocument();
    fillReady();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(text.successTitle)).toBeVisible();
    expect(move.mock.calls[0]?.slice(1, 3)).toEqual([
      'a',
      expect.objectContaining({ kind: 'merge', target_vessel_id: 'b', volume_l: 5.5 }),
    ]);
  });

  it.each([
    'recipe_version_mismatch',
    'target_occupancy_unavailable',
    'target_capacity_exceeded',
    'batch_closed',
  ])('shows the merge refusal %s in clear text, without the English title', async (code) => {
    list.mockResolvedValue(page);
    move.mockRejectedValueOnce(
      new ApiError(409, {
        type: '/errors/conflict',
        title: 'Server title',
        status: 409,
        code: 'conflict',
        errors: [{ field: '/target_vessel_id', code }],
      }),
    );
    render(<E39Route actorId="operator" workspaceId="w" />);
    await screen.findByRole('button', { name: text.submit });
    choose(text.modeLabel, text.modeOptions.merge);
    fillReady();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(text.fieldErrors[code]!)).toBeVisible();
    expect(screen.queryByText(/Server title/)).not.toBeInTheDocument();
  });

  it('sends no loss_l when the loss field is empty', async () => {
    list.mockResolvedValue(page);
    move.mockResolvedValueOnce(result);
    render(<E39Route actorId="operator" workspaceId="w" />);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(text.successTitle)).toBeVisible();
    expect(move).toHaveBeenCalledTimes(1);
    expect(move.mock.calls[0]?.[2]).not.toHaveProperty('loss_l');
  });

  it('sends loss_l with a comma decimal', async () => {
    list.mockResolvedValue(page);
    move.mockResolvedValueOnce(result);
    render(<E39Route actorId="operator" workspaceId="w" />);
    await fill();
    setLoss('1,5');
    fireEvent.click(screen.getByRole('button', { name: text.submit }));
    expect(await screen.findByText(text.successTitle)).toBeVisible();
    expect(move).toHaveBeenCalledTimes(1);
    expect(move.mock.calls[0]?.[2]).toMatchObject({ volume_l: 5.5, loss_l: 1.5 });
  });

  it('shows the loss error and sends nothing when the loss is larger than the volume', async () => {
    list.mockResolvedValue(page);
    render(<E39Route actorId="operator" workspaceId="w" />);
    await fill();
    setLoss('6');
    const button = screen.getByRole('button', { name: text.submit });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form') as HTMLFormElement);
    expect(await screen.findByText(text.lossError)).toBeVisible();
    expect(move).not.toHaveBeenCalled();
  });

  it('shows list error and retries into the empty state', async () => {
    list
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<E39Route actorId="operator" workspaceId="w" />);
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
    const { rerender } = render(<E39Route actorId="operator" workspaceId="old" />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    rerender(<E39Route actorId="operator" workspaceId="new" />);
    expect(await screen.findByText(text.forbiddenTitle)).toBeVisible();
    expect(list.mock.calls[0]?.[1]?.aborted).toBe(true);
    await act(async () => {
      finish(page);
    });
    expect(screen.getByText(text.forbiddenTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.submit })).not.toBeInTheDocument();
  });
});
