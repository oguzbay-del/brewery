import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CalendarEntry } from './api';

const api = vi.hoisted(() => ({
  listCalendar: vi.fn(),
  createBackwardPlan: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import CalendarScreen from './CalendarScreen';

beforeEach(() => {
  api.listCalendar.mockReset();
  api.createBackwardPlan.mockReset();
});

afterEach(() => cleanup());

describe('CalendarScreen', () => {
  it('shows loading state', () => {
    api.listCalendar.mockReturnValue(new Promise(() => {}));
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading calendar.');
  });

  it('exposes accessible date-range controls', () => {
    api.listCalendar.mockReturnValue(new Promise(() => {}));
    render(<CalendarScreen workspaceId="ws-1" />);
    const from = screen.getByLabelText('From');
    const to = screen.getByLabelText('To');

    expect(from).toHaveAttribute('type', 'date');
    expect(from).toHaveAccessibleName('From');
    expect(to).toHaveAttribute('type', 'date');
    expect(to).toHaveAccessibleName('To');
  });

  it('shows empty state', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No calendar entries.')).toBeInTheDocument();
  });

  it('groups entries by planned date', async () => {
    api.listCalendar.mockResolvedValue({
      items: [
        {
          batch_id: 'batch-1',
          code: 'B-0001',
          name: 'House IPA',
          planned_date: '2026-11-28',
          stage: 'planned',
          steps: [],
        },
      ],
    });
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(await screen.findByText('House IPA')).toBeInTheDocument();
    expect(screen.getByText('B-0001')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '2026-11-28' })).toBeInTheDocument();
  });

  it('shows error and retries', async () => {
    const initialRequest = deferred<{ items: CalendarEntry[] }>();
    const retryRequest = deferred<{ items: CalendarEntry[] }>();
    api.listCalendar
      .mockReturnValueOnce(initialRequest.promise)
      .mockReturnValueOnce(retryRequest.promise);
    render(<CalendarScreen workspaceId="ws-1" />);

    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(1));
    await act(async () => initialRequest.reject(new Error('failed')));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(2));
    await act(async () =>
      retryRequest.resolve({
        items: [
          {
            batch_id: 'batch-retry',
            code: 'B-RETRY',
            name: 'Recovered batch',
            planned_date: '2026-12-01',
            stage: 'planned',
            steps: [],
          },
        ],
      }),
    );
    expect(await screen.findByText('Recovered batch')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reloads when date range changes', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByText('No calendar entries.');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
    await waitFor(() =>
      expect(api.listCalendar).toHaveBeenCalledWith(
        'ws-1',
        '2020-01-01',
        expect.any(String),
        expect.any(AbortSignal),
      ),
    );
  });

  it('does not replace current results with a stale date-range response', async () => {
    const initialRequest = deferred<{ items: CalendarEntry[] }>();
    const staleRequest = deferred<{ items: CalendarEntry[] }>();
    const currentRequest = deferred<{ items: CalendarEntry[] }>();
    api.listCalendar
      .mockReturnValueOnce(initialRequest.promise)
      .mockReturnValueOnce(staleRequest.promise)
      .mockReturnValueOnce(currentRequest.promise);
    render(<CalendarScreen workspaceId="ws-1" />);

    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2020-02-01' } });
    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(3));

    await act(async () =>
      currentRequest.resolve({
        items: [
          {
            batch_id: 'batch-current',
            code: 'B-CURRENT',
            name: 'Current result',
            planned_date: '2026-12-15',
            stage: 'planned',
            steps: [],
          },
        ],
      }),
    );
    expect(await screen.findByText('Current result')).toBeInTheDocument();

    await act(async () =>
      staleRequest.resolve({
        items: [
          {
            batch_id: 'batch-stale',
            code: 'B-STALE',
            name: 'Stale result',
            planned_date: '2026-12-10',
            stage: 'planned',
            steps: [],
          },
        ],
      }),
    );
    expect(screen.getByText('Current result')).toBeInTheDocument();
    expect(screen.queryByText('Stale result')).not.toBeInTheDocument();
  });

  it('plans backward dates', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    api.createBackwardPlan.mockResolvedValue({
      brew_date: '2026-10-30',
      conditioning_days: 14,
      fermentation_days: 14,
      ready_date: '2026-11-27',
      stages: [],
    });
    render(<CalendarScreen workspaceId="ws-1" />);
    fireEvent.change(screen.getByLabelText('Recipe version ID'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByText('2026-10-30')).toBeInTheDocument();
    expect(screen.getAllByText('14')).toHaveLength(2);
  });

  it('validates backward plan fields', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByText('No calendar entries.');
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
  });

  it('shows backward plan API errors', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    api.createBackwardPlan.mockRejectedValue(new Error('failed'));
    render(<CalendarScreen workspaceId="ws-1" />);
    fireEvent.change(screen.getByLabelText('Recipe version ID'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
  });
});
