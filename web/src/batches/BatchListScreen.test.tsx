import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatchSummary: vi.fn(),
}));
const locale = vi.hoisted(() => ({ value: 'en' }));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => locale.value }));

import BatchListScreen from './BatchListScreen';

beforeEach(() => {
  api.listBatches.mockReset();
  api.getBatchSummary.mockReset();
  locale.value = 'en';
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

  it('opens and closes batch summary', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
      next_cursor: null,
    });
    api.getBatchSummary.mockResolvedValue({
      plan: { volume_l: 20, og_sg: 1.055, fg_sg: 1.012, abv_pct: 5.6 },
      actual: { volume_l: 19.5, og_sg: 1.057, fg_sg: 1.011, abv_pct: null },
      steps: { done: 3, total: 7, items: [] },
    });
    render(<BatchListScreen workspaceId="ws-1" />);
    const batchButton = await screen.findByRole('button', { name: /House IPA/ });
    fireEvent.click(batchButton);
    expect(await screen.findByRole('heading', { name: 'Summary: House IPA' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Summary: House IPA' })).toHaveFocus();
    expect(screen.getByText('Steps done: 3 / 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(batchButton).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'Summary: House IPA' })).not.toBeInTheDocument();
  });

  it('loads the next cursor and appends the page', async () => {
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: '1', name: 'First', code: 'A', stage: 'planned' }],
        next_cursor: 'cursor 1',
      })
      .mockResolvedValueOnce({
        items: [{ id: '2', name: 'Second', code: 'B', stage: 'brewing' }],
        next_cursor: null,
      });
    render(<BatchListScreen workspaceId="ws-1" />);
    const more = await screen.findByRole('button', { name: 'Load more' });
    more.focus();
    fireEvent.click(more);
    expect(await screen.findByText('Second')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Second/ })).toHaveFocus());
    expect(screen.getByText('First')).toBeInTheDocument();
    expect(api.listBatches).toHaveBeenLastCalledWith(
      'ws-1',
      { stage: undefined, q: undefined, cursor: 'cursor 1' },
      expect.any(AbortSignal),
    );
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('retries a failed next page without losing the list', async () => {
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: '1', name: 'First', code: 'A', stage: 'planned' }],
        next_cursor: 'next',
      })
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('More batches could not be loaded.');
    expect(screen.getByText('First')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(api.listBatches).toHaveBeenCalledTimes(3));
  });

  it('shows summary loading, errors, retry and the plan actual table', async () => {
    api.listBatches.mockResolvedValue({
      items: [{ id: '1', name: 'First', code: 'A', stage: 'planned' }],
      next_cursor: null,
    });
    api.getBatchSummary.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce({
      plan: { volume_l: 20, og_sg: 1.055, fg_sg: 1.012, abv_pct: 5.6, ibu: 42, color_srm: 8 },
      actual: { volume_l: 19.5, og_sg: 1.057, fg_sg: null, abv_pct: null },
      steps: { done: 0, total: 1, items: [] },
    });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /First/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Loading summary.');
    expect(await screen.findByRole('alert')).toHaveTextContent('Summary could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Plan' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Actual' })).toBeInTheDocument();
    expect(
      within(within(table).getByRole('row', { name: /Final gravity/ })).getByText('–'),
    ).toBeInTheDocument();
    expect(
      within(within(table).getByRole('row', { name: /Bitterness/ })).getByText('42'),
    ).toBeInTheDocument();
  });

  it('aborts and ignores a stale summary when selection changes', async () => {
    let resolveOld!: (value: unknown) => void;
    api.listBatches.mockResolvedValue({
      items: [
        { id: '1', name: 'First', code: 'A', stage: 'planned' },
        { id: '2', name: 'Second', code: 'B', stage: 'brewing' },
      ],
      next_cursor: null,
    });
    api.getBatchSummary
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockReturnValueOnce(new Promise(() => {}));
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /First/ }));
    const signal = api.getBatchSummary.mock.calls[0]![2] as AbortSignal;
    fireEvent.click(screen.getByRole('button', { name: /Second/ }));
    expect(signal.aborted).toBe(true);
    await act(async () => resolveOld({ plan: {}, actual: {}, steps: { done: 0, total: 0 } }));
    expect(screen.getByRole('heading', { name: 'Summary: Second' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading summary.');
  });

  it('clears and aborts old workspace results', async () => {
    let resolveOld!: (value: unknown) => void;
    api.listBatches
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    const { rerender } = render(<BatchListScreen workspaceId="old" />);
    const signal = api.listBatches.mock.calls[0]![2] as AbortSignal;
    rerender(<BatchListScreen workspaceId="new" />);
    expect(signal.aborted).toBe(true);
    await screen.findByText('No batches.');
    await act(async () =>
      resolveOld({
        items: [{ id: '1', name: 'Old', code: 'A', stage: 'planned' }],
        next_cursor: null,
      }),
    );
    expect(screen.queryByText('Old')).not.toBeInTheDocument();
  });

  it('shows Turkish text with diacritics', async () => {
    locale.value = 'tr';
    api.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<BatchListScreen workspaceId="ws-1" />);
    expect(screen.getByLabelText('Aşama')).toBeInTheDocument();
    expect(await screen.findByText('Parti yok.')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Bütün aşamalar' })).toBeInTheDocument();
  });

  it('aborts a pending page and hides the summary when the filter changes', async () => {
    let resolveMore!: (value: unknown) => void;
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: '1', name: 'First', code: 'A', stage: 'planned' }],
        next_cursor: 'next',
      })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveMore = resolve;
        }),
      )
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    api.getBatchSummary.mockReturnValue(new Promise(() => {}));
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /First/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    const pageSignal = api.listBatches.mock.calls[1]![2] as AbortSignal;
    const summarySignal = api.getBatchSummary.mock.calls[0]![2] as AbortSignal;
    fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'brewing' } });
    expect(pageSignal.aborted).toBe(true);
    expect(summarySignal.aborted).toBe(true);
    expect(screen.queryByRole('complementary', { name: 'Summary' })).not.toBeInTheDocument();
    await screen.findByText('No batches.');
    await act(async () =>
      resolveMore({
        items: [{ id: '2', name: 'Stale', code: 'B', stage: 'planned' }],
        next_cursor: null,
      }),
    );
    expect(screen.queryByText('Stale')).not.toBeInTheDocument();
  });
});
