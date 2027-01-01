import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatchSummary: vi.fn(),
  updateTastingNote: vi.fn(),
  transitionBatch: vi.fn(),
  deleteBatch: vi.fn(),
  getBatch: vi.fn(),
  TASTING_NOTE_MAX: 4000,
}));

const brewDayApi = vi.hoisted(() => ({
  listBrewDaySteps: vi.fn(),
  getBrewDayPackage: vi.fn(),
  updateBrewDayStep: vi.fn(),
}));

vi.mock('./api', () => api);
// ActualAmounts has its own tests; here only its place in the selected batch view counts.
vi.mock('./ActualAmounts', () => ({
  default: ({ batchId }: { batchId: string }) => <div data-testid="actuals">{batchId}</div>,
}));
vi.mock('./brew-day/api', () => brewDayApi);
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import { ApiError } from '../api/errors';
import BatchListScreen from './BatchListScreen';

beforeEach(() => {
  api.listBatches.mockReset();
  api.getBatchSummary.mockReset();
  api.updateTastingNote.mockReset();
  api.transitionBatch.mockReset();
  api.deleteBatch.mockReset();
  api.getBatch.mockReset();
  brewDayApi.listBrewDaySteps.mockReset();
  brewDayApi.getBrewDayPackage.mockReset();
  brewDayApi.updateBrewDayStep.mockReset();
});

afterEach(() => cleanup());

describe('BatchListScreen', () => {
  it('shows loading state', () => {
    api.listBatches.mockReturnValue(new Promise(() => {}));
    render(<BatchListScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading batches.');
  });

  it('shows an empty state', async () => {
    api.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No batches.')).toBeInTheDocument();
  });

  it('shows batch names, codes and stage labels', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
      next_cursor: null,
    });
    render(<BatchListScreen workspaceId="ws-1" />);
    expect(await screen.findByText('House IPA')).toBeInTheDocument();
    expect(screen.getByText('B-0001')).toBeInTheDocument();
    expect(screen.getAllByText('Brewing').length).toBeGreaterThan(0);
  });

  it('shows an error and retries', async () => {
    api.listBatches
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Batches could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.listBatches).toHaveBeenCalledTimes(2));
  });

  it('sends the version of the saved tasting note with the next stage', async () => {
    const batch = { id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'packaging' };
    api.listBatches.mockResolvedValue({ items: [{ ...batch, version: 7 }], next_cursor: null });
    api.getBatchSummary.mockResolvedValue({ batch: { ...batch, version: 7 } });
    api.updateTastingNote.mockResolvedValue({ ...batch, tasting_note: 'Dry.', version: 8 });
    api.transitionBatch.mockResolvedValue({ ...batch, stage: 'completed', version: 9 });
    render(<BatchListScreen workspaceId="ws-1" workspaceCanRecord />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write the tasting note' }), {
      target: { value: 'Dry.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save tasting note' }));
    expect(await screen.findByText('Tasting note saved.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Complete batch' }));
    await waitFor(() =>
      expect(api.transitionBatch).toHaveBeenCalledWith('ws-1', 'batch-1', 'completed', 8),
    );
  });

  it('filters by stage', async () => {
    api.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    await screen.findByText('No batches.');
    fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'fermenting' } });
    await waitFor(() =>
      expect(api.listBatches).toHaveBeenCalledWith(
        'ws-1',
        { stage: 'fermenting', q: undefined },
        expect.any(AbortSignal),
      ),
    );
  });

  it('filters by search text', async () => {
    api.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    await screen.findByText('No batches.');
    fireEvent.change(screen.getByLabelText('Search batches'), { target: { value: 'IPA' } });
    await waitFor(() =>
      expect(api.listBatches).toHaveBeenCalledWith(
        'ws-1',
        { stage: undefined, q: 'IPA' },
        expect.any(AbortSignal),
      ),
    );
  });

  it('loads the next cursor and keeps each batch only once', async () => {
    const first = { id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' };
    const second = { id: 'batch-2', name: 'Pale Ale', code: 'B-0002', stage: 'brewing' };
    api.listBatches
      .mockResolvedValueOnce({ items: [first], next_cursor: 'next' })
      .mockResolvedValueOnce({ items: [first, second], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Pale Ale')).toBeInTheDocument();
    expect(screen.getAllByText('House IPA')).toHaveLength(1);
    expect(api.listBatches).toHaveBeenLastCalledWith(
      'ws-1',
      { stage: undefined, q: undefined, cursor: 'next' },
      expect.any(AbortSignal),
    );
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('keeps existing batches when a later page fails and retries the cursor', async () => {
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
        next_cursor: 'next',
      })
      .mockRejectedValueOnce(new Error('page failed'))
      .mockResolvedValueOnce({
        items: [{ id: 'batch-2', name: 'Pale Ale', code: 'B-0002', stage: 'brewing' }],
        next_cursor: null,
      });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('House IPA')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Pale Ale')).toBeInTheDocument();
    expect(api.listBatches).toHaveBeenLastCalledWith(
      'ws-1',
      { stage: undefined, q: undefined, cursor: 'next' },
      expect.any(AbortSignal),
    );
  });

  it('resets pagination and ignores an obsolete page after a filter changes', async () => {
    let resolveOld!: (value: unknown) => void;
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
        next_cursor: 'next',
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve;
          }),
      )
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(api.listBatches).toHaveBeenCalledTimes(2));
    const signal = api.listBatches.mock.calls[1]![2] as AbortSignal;
    fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'fermenting' } });
    expect(await screen.findByText('No batches.')).toBeInTheDocument();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      resolveOld({
        items: [{ id: 'batch-2', name: 'Old page', code: 'B-0002', stage: 'brewing' }],
        next_cursor: null,
      });
    });
    expect(screen.queryByText('Old page')).not.toBeInTheDocument();
    expect(api.listBatches).toHaveBeenLastCalledWith(
      'ws-1',
      { stage: 'fermenting', q: undefined },
      expect.any(AbortSignal),
    );
  });

  it('sorts from the first page and keeps the order for the next pages', async () => {
    const batch = (id: string, name: string) => ({ id, name, code: id, stage: 'brewing' });
    api.listBatches
      .mockResolvedValueOnce({ items: [batch('b4', 'Newest')], next_cursor: 'new-2' })
      .mockResolvedValueOnce({ items: [batch('b3', 'Newer')], next_cursor: 'new-3' })
      .mockResolvedValueOnce({ items: [batch('b1', 'Oldest')], next_cursor: 'old-2' })
      .mockResolvedValueOnce({ items: [batch('b2', 'Older')], next_cursor: null })
      .mockResolvedValueOnce({ items: [batch('b4', 'Newest')], next_cursor: null });
    const names = () => screen.getAllByRole('listitem').map((item) => item.textContent);
    const request = (sort?: 'id', cursor?: string) => [
      'ws-1',
      { stage: undefined, q: undefined, ...(sort ? { sort } : {}), ...(cursor ? { cursor } : {}) },
      expect.any(AbortSignal),
    ];
    render(<BatchListScreen workspaceId="ws-1" />);
    const sort = screen.getByRole('combobox', { name: 'Sort' });
    expect(sort).toHaveDisplayValue('Newest first');
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await screen.findByText('Newer');
    expect(names()).toEqual([expect.stringContaining('Newest'), expect.stringContaining('Newer')]);

    fireEvent.change(sort, { target: { value: 'id' } });
    expect(screen.getByRole('status')).toHaveTextContent('Loading batches.');
    await screen.findByText('Oldest');
    expect(names()).toEqual([expect.stringContaining('Oldest')]);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByText('Older');
    expect(names()).toEqual([expect.stringContaining('Oldest'), expect.stringContaining('Older')]);

    fireEvent.change(sort, { target: { value: '-id' } });
    await screen.findByText('Newest');
    expect(names()).toEqual([expect.stringContaining('Newest')]);
    expect(api.listBatches.mock.calls).toEqual([
      request(),
      request(undefined, 'new-2'),
      request('id'),
      request('id', 'old-2'),
      request(),
    ]);
  });

  it('opens and closes batch summary', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
      next_cursor: null,
    });
    api.getBatchSummary.mockResolvedValue({
      plan: { volume_l: 20 },
      actual: { volume_l: 19.5 },
      steps: { done: 3, total: 7, items: [] },
    });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    expect(await screen.findByText('3 / 7')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Summary' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Fermentation readings' })).toHaveAttribute(
      'href',
      '#/batches/batch-1/fermentation',
    );
    expect(screen.getByRole('link', { name: 'Paper transfer' })).toHaveAttribute(
      'href',
      '#/batches/batch-1/paper',
    );
    expect(screen.getByRole('link', { name: 'Ingredient deviations' })).toHaveAttribute(
      'href',
      '#/batches/batch-1/deviations',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Summary')).not.toBeInTheDocument();
  });

  it('saves the tasting note with the route workspace and the server batch shape', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
      next_cursor: null,
    });
    // The server `Batch` has no workspace_id: the route gives the workspace.
    api.getBatchSummary.mockResolvedValue({
      batch: { id: 'batch-1', code: 'B-0001', version: 3, tasting_note: null },
      plan: { volume_l: 20 },
      actual: { volume_l: 19.5 },
      steps: { done: 3, total: 7, items: [] },
    });
    api.updateTastingNote.mockResolvedValue({ id: 'batch-1', version: 4, tasting_note: 'Crisp.' });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    const field = await screen.findByLabelText('Write the tasting note');
    expect(field).not.toBeDisabled();
    fireEvent.change(field, { target: { value: 'Crisp.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save tasting note' }));
    await waitFor(() =>
      expect(api.updateTastingNote).toHaveBeenCalledWith('ws-1', 'batch-1', 'Crisp.', 3),
    );
  });

  it('shows a summary error and retries without losing the batch list', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
      next_cursor: null,
    });
    api.getBatchSummary
      .mockRejectedValueOnce(new Error('summary failed'))
      .mockResolvedValueOnce({ steps: { done: 2, total: 5, items: [] } });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /House IPA/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('2 / 5')).toBeInTheDocument();
    expect(api.getBatchSummary).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('actuals')).toHaveTextContent('batch-1');
  });

  it('ignores an older summary after selecting another batch', async () => {
    api.listBatches.mockResolvedValue({
      items: [
        { id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' },
        { id: 'batch-2', name: 'Pale Ale', code: 'B-0002', stage: 'fermenting' },
      ],
      next_cursor: null,
    });
    let resolveOld!: (value: unknown) => void;
    api.getBatchSummary
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve;
          }),
      )
      .mockResolvedValueOnce({ steps: { done: 2, total: 5, items: [] } });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await waitFor(() => expect(api.getBatchSummary).toHaveBeenCalledTimes(1));
    const signal = api.getBatchSummary.mock.calls[0]![2] as AbortSignal;
    fireEvent.click(screen.getByRole('button', { name: /Pale Ale/ }));
    expect(await screen.findByText('2 / 5')).toBeInTheDocument();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      resolveOld({ steps: { done: 9, total: 10, items: [] } });
    });
    expect(screen.queryByText('9 / 10')).not.toBeInTheDocument();
    expect(screen.getByText('2 / 5')).toBeInTheDocument();
  });

  it('aborts the summary when the workspace changes', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
      next_cursor: null,
    });
    let resolveOld!: (value: unknown) => void;
    api.getBatchSummary.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    const { rerender } = render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await waitFor(() => expect(api.getBatchSummary).toHaveBeenCalledTimes(1));
    const signal = api.getBatchSummary.mock.calls[0]![2] as AbortSignal;
    api.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    rerender(<BatchListScreen workspaceId="ws-2" />);
    expect(signal.aborted).toBe(true);
    await act(async () => {
      resolveOld({ steps: { done: 9, total: 10, items: [] } });
    });
    expect(await screen.findByText('No batches.')).toBeInTheDocument();
    expect(screen.queryByText('9 / 10')).not.toBeInTheDocument();
  });

  it('opens brew day from the summary, returns to a refreshed summary, and retains list pages', async () => {
    const first = { id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' };
    const second = { id: 'batch-2', name: 'Pale Ale', code: 'B-0002', stage: 'brewing' };
    api.listBatches
      .mockResolvedValueOnce({ items: [first], next_cursor: 'next' })
      .mockResolvedValueOnce({ items: [second], next_cursor: null });
    api.getBatchSummary
      .mockResolvedValueOnce({ steps: { done: 3, total: 7, items: [] } })
      .mockResolvedValueOnce({ steps: { done: 4, total: 7, items: [] } });
    brewDayApi.listBrewDaySteps.mockResolvedValue({ items: [], next_cursor: null });
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });

    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Pale Ale')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /House IPA/ }));
    expect(await screen.findByText('3 / 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));

    expect(await screen.findByRole('heading', { name: 'Brew day', level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(brewDayApi.listBrewDaySteps).toHaveBeenCalledWith(
      'ws-1',
      'batch-1',
      expect.any(AbortSignal),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to summary' }));
    expect(await screen.findByText('4 / 7')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
    expect(screen.getByText('Pale Ale')).toBeInTheDocument();
    expect(screen.getByText('House IPA')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(api.getBatchSummary).toHaveBeenCalledTimes(2);
  });

  it('aborts the selected brew day when the workspace changes', async () => {
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
        next_cursor: null,
      })
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    api.getBatchSummary.mockResolvedValue({ steps: { done: 0, total: 1, items: [] } });
    let resolveOld!: (value: unknown) => void;
    brewDayApi.listBrewDaySteps.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });

    const { rerender } = render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await screen.findByText('0 / 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));
    await screen.findByRole('heading', { name: 'Brew day', level: 1 });
    expect(screen.getByRole('status')).toHaveTextContent('Loading brew day.');
    await waitFor(() => expect(brewDayApi.listBrewDaySteps).toHaveBeenCalledTimes(1));
    const signal = brewDayApi.listBrewDaySteps.mock.calls[0]![2] as AbortSignal;

    rerender(<BatchListScreen workspaceId="ws-2" />);
    expect(await screen.findByText('No batches.')).toBeInTheDocument();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      resolveOld({
        items: [
          {
            id: 'old-step',
            name: 'Old workspace step',
            position: 1,
            status: 'pending',
            version: 1,
          },
        ],
        next_cursor: null,
      });
    });
    expect(screen.queryByText('Old workspace step')).not.toBeInTheDocument();
  });

  describe('delete', () => {
    const batch = { id: 'batch-1', name: 'House IPA', code: 'B-1', stage: 'planned', version: 3 };

    async function open(canDelete: boolean) {
      api.listBatches.mockResolvedValue({ items: [batch], next_cursor: null });
      api.getBatchSummary.mockResolvedValue({ steps: { done: 0, total: 1, items: [] } });
      render(<BatchListScreen workspaceId="ws-1" workspaceCanDelete={canDelete} />);
      fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
      await screen.findByText('0 / 1');
    }

    async function confirmDelete() {
      fireEvent.click(screen.getByRole('button', { name: 'Delete: House IPA' }));
      const dialog = await screen.findByRole('dialog', { name: 'Delete House IPA?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    }

    it('has no action without the permission', async () => {
      await open(false);
      expect(screen.queryByRole('button', { name: 'Delete: House IPA' })).not.toBeInTheDocument();
    });

    it('removes the batch from the list after the confirmation', async () => {
      await open(true);
      api.deleteBatch.mockResolvedValue(undefined);
      await confirmDelete();
      expect(await screen.findByText(/House IPA was deleted/)).toBeInTheDocument();
      expect(api.deleteBatch).toHaveBeenCalledWith('ws-1', 'batch-1', 3);
      expect(screen.queryByRole('button', { name: /House IPA/ })).not.toBeInTheDocument();
    });

    it('reads the batch again after a version conflict', async () => {
      await open(true);
      api.deleteBatch.mockRejectedValueOnce(new ApiError(412, null)).mockResolvedValue(undefined);
      api.getBatch.mockResolvedValue({ ...batch, version: 4 });
      await confirmDelete();
      expect(await screen.findByText(/The record changed/)).toBeInTheDocument();
      await waitFor(() => expect(api.getBatch).toHaveBeenCalled());
      await act(async () => {});
      await confirmDelete();
      await waitFor(() => expect(api.deleteBatch).toHaveBeenLastCalledWith('ws-1', 'batch-1', 4));
    });
  });
});
