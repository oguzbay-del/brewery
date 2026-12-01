import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import ProductionBoard, { type ProductionBoardLabels } from './ProductionBoard';

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => api);

const labels: ProductionBoardLabels = {
  title: 'Board',
  limitation: 'Vessel and batch links are not available.',
  vessels: 'Vessels',
  batches: 'Batches',
  loading: 'Loading',
  error: 'Could not load',
  denied: 'Access denied',
  emptyVessels: 'No vessels',
  emptyBatches: 'No batches',
  retry: 'Retry',
  more: 'More',
  cleaningStatus: 'Recorded cleaning status:',
  unknownStatus: 'Unknown',
  batchStages: { brewing: 'Brewing' },
  cleaningStatuses: { clean: 'Clean' },
};

beforeEach(() => api.apiFetch.mockReset());
afterEach(cleanup);

describe('ProductionBoard', () => {
  it('reads workspace-scoped lists and renders their recorded statuses separately', async () => {
    api.apiFetch.mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('/vessels')
          ? {
              items: [{ id: 'v1', name: 'Tank', code: 'FV1', cleaning_status: 'clean' }],
              next_cursor: null,
            }
          : {
              items: [{ id: 'b1', name: 'Ale', code: 'B1', stage: 'brewing' }],
              next_cursor: null,
            },
      ),
    );
    render(<ProductionBoard workspaceId="ws 1" allowed labels={labels} />);
    expect(await screen.findByText('Tank')).toBeInTheDocument();
    expect(screen.getByText('Ale')).toBeInTheDocument();
    expect(screen.getByText('Clean')).toBeInTheDocument();
    expect(screen.getByText('Brewing')).toBeInTheDocument();
    expect(screen.getByText(labels.limitation)).toBeInTheDocument();
    expect(api.apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/vessels', {
      signal: expect.any(AbortSignal),
    });
    expect(api.apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/batches', {
      signal: expect.any(AbortSignal),
    });
  });

  it('shows empty states and loads another page by keyboard', async () => {
    api.apiFetch.mockImplementation((path: string) =>
      Promise.resolve(
        path.includes('/vessels') && !path.includes('?')
          ? { items: [{ id: 'v1', name: 'Tank' }], next_cursor: 'next cursor' }
          : { items: [], next_cursor: null },
      ),
    );
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    expect(await screen.findByText('No batches')).toBeInTheDocument();
    const more = await screen.findByRole('button', { name: 'More' });
    more.focus();
    expect(more).toHaveFocus();
    fireEvent.click(more);
    await waitFor(() =>
      expect(api.apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/vessels?cursor=next+cursor', {
        signal: expect.any(AbortSignal),
      }),
    );
    expect(screen.getByText('Tank')).toBeInTheDocument();
  });

  it('shows independent errors and retries', async () => {
    api.apiFetch.mockImplementation((path: string) =>
      path.endsWith('/vessels')
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({ items: [], next_cursor: null }),
    );
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    expect(await screen.findByText('Could not load')).toBeInTheDocument();
    expect(await screen.findByText('No batches')).toBeInTheDocument();
    api.apiFetch.mockResolvedValue({ items: [], next_cursor: null });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No vessels')).toBeInTheDocument();
  });

  it('does not request data without host access and displays server permission errors', async () => {
    const view = render(<ProductionBoard workspaceId="ws" allowed={false} labels={labels} />);
    expect(screen.getByText('Access denied')).toBeInTheDocument();
    expect(api.apiFetch).not.toHaveBeenCalled();
    api.apiFetch.mockRejectedValue(new ApiError(403, null));
    view.rerender(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    await waitFor(() => expect(screen.getAllByText('Access denied')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('clears loaded data if a later page is forbidden', async () => {
    api.apiFetch.mockImplementation((path: string) => {
      if (path.includes('?')) return Promise.reject(new ApiError(403, null));
      return Promise.resolve(
        path.endsWith('/vessels')
          ? { items: [{ id: 'v1', name: 'Tank' }], next_cursor: 'next' }
          : { items: [], next_cursor: null },
      );
    });
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    fireEvent.click(await screen.findByRole('button', { name: 'More' }));
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('Tank')).not.toBeInTheDocument();
  });

  it('aborts old requests and never shows results from a previous workspace', async () => {
    const pending: Array<{ resolve: (value: unknown) => void; signal: AbortSignal }> = [];
    api.apiFetch.mockImplementation((_path: string, options: { signal: AbortSignal }) =>
      new Promise((resolve) => pending.push({ resolve, signal: options.signal })),
    );
    const view = render(<ProductionBoard workspaceId="old" allowed labels={labels} />);
    view.rerender(<ProductionBoard workspaceId="new" allowed labels={labels} />);
    expect(pending[0]?.signal.aborted).toBe(true);
    expect(pending[1]?.signal.aborted).toBe(true);
    pending[0]?.resolve({ items: [{ id: 'old', name: 'Old tank' }], next_cursor: null });
    pending[2]?.resolve({ items: [], next_cursor: null });
    pending[3]?.resolve({ items: [], next_cursor: null });
    expect(await screen.findByText('No vessels')).toBeInTheDocument();
    expect(screen.queryByText('Old tank')).not.toBeInTheDocument();
    view.unmount();
    expect(pending.every(({ signal }) => signal.aborted)).toBe(true);
  });

  it('does not invent labels for unrecognized statuses', async () => {
    api.apiFetch.mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('/vessels')
          ? { items: [], next_cursor: null }
          : {
              items: [{ id: 'b1', name: 'Ale', code: 'B1', stage: 'future' }],
              next_cursor: null,
            },
      ),
    );
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    const item = (await screen.findByText('Ale')).closest('li');
    expect(item && within(item).getByText('Unknown')).toBeInTheDocument();
  });
});
