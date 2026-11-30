import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatchSummary: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import BatchListScreen from './BatchListScreen';

beforeEach(() => {
  api.listBatches.mockReset();
  api.getBatchSummary.mockReset();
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
      plan: { volume_l: 20 },
      actual: { volume_l: 19.5 },
      steps: { done: 3, total: 7, items: [] },
    });
    render(<BatchListScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    expect(await screen.findByText('Summary')).toBeInTheDocument();
    expect(screen.getByText('3 / 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Summary')).not.toBeInTheDocument();
  });
});
