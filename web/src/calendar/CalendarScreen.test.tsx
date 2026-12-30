import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CalendarEntry } from './api';

const api = vi.hoisted(() => ({
  listCalendar: vi.fn(),
  createBackwardPlan: vi.fn(),
  listPlanRecipes: vi.fn(),
}));
const locale = vi.hoisted(() => ({ value: 'en' }));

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
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => locale.value }));

import CalendarScreen from './CalendarScreen';

beforeEach(() => {
  locale.value = 'en';
  api.listCalendar.mockReset();
  api.createBackwardPlan.mockReset();
  api.listPlanRecipes.mockReset();
  api.listPlanRecipes.mockResolvedValue([{ name: 'House IPA', approved_version_id: 'rv-1' }]);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('CalendarScreen', () => {
  it('shows loading state', () => {
    api.listCalendar.mockReturnValue(new Promise(() => {}));
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading calendar.');
  });

  it('exposes accessible keyboard-focusable date-range controls', () => {
    api.listCalendar.mockReturnValue(new Promise(() => {}));
    render(<CalendarScreen workspaceId="ws-1" />);
    const from = screen.getByLabelText('From');
    const to = screen.getByLabelText('To');

    expect(from).toHaveAttribute('type', 'date');
    expect(from).toHaveAccessibleName('From');
    expect(to).toHaveAttribute('type', 'date');
    expect(to).toHaveAccessibleName('To');
    from.focus();
    expect(from).toHaveFocus();
    to.focus();
    expect(to).toHaveFocus();
  });

  it.each([
    ['en', 'Calendar', 'From', 'To', 'Loading calendar.'],
    ['tr', 'Takvim', 'Başlangıç', 'Bitiş', 'Takvim yükleniyor.'],
  ])('keeps %s range controls and loading text accessible', (value, title, from, to, loading) => {
    locale.value = value;
    api.listCalendar.mockReturnValue(new Promise(() => {}));
    render(<CalendarScreen workspaceId="ws-1" />);

    expect(screen.getByRole('heading', { name: title, level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText(from)).toHaveAccessibleName(from);
    expect(screen.getByLabelText(to)).toHaveAccessibleName(to);
    expect(screen.getByRole('status')).toHaveTextContent(loading);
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
    expect(screen.getByRole('region', { name: 'Nov 28, 2026' })).toBeInTheDocument();
    expect(screen.queryByText('2026-11-28')).not.toBeInTheDocument();
  });

  it('shows a Turkish calendar day and not the ISO date', async () => {
    locale.value = 'tr';
    api.listCalendar.mockResolvedValue({
      items: [
        {
          batch_id: 'batch-tr',
          code: 'B-TR',
          name: 'Ev IPA',
          planned_date: '2026-11-28',
          stage: 'fermenting',
          steps: [],
        },
      ],
    });
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Ev IPA')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '28 Kas 2026' })).toBeInTheDocument();
    expect(screen.queryByText('2026-11-28')).not.toBeInTheDocument();
    expect(screen.queryByText('fermenting')).not.toBeInTheDocument();
  });

  it('displays the server calendar date without a timezone conversion', async () => {
    vi.stubEnv('TZ', 'Pacific/Kiritimati');
    api.listCalendar.mockResolvedValue({
      items: [
        {
          batch_id: 'batch-timezone',
          code: 'B-TZ',
          name: 'Timezone-safe batch',
          planned_date: '2026-01-01',
          stage: 'planned',
          steps: [],
        },
      ],
    });
    render(<CalendarScreen workspaceId="ws-1" />);

    expect(await screen.findByText('Timezone-safe batch')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Jan 1, 2026' })).toBeInTheDocument();
    expect(screen.queryByText('2025-12-31')).not.toBeInTheDocument();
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

  it('keeps the backward plan form available when the calendar fails', async () => {
    api.listCalendar.mockRejectedValue(new Error('failed'));
    render(<CalendarScreen workspaceId="ws-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
    expect(screen.getByLabelText('Recipe')).toBeVisible();
    expect(screen.getByLabelText('Ready date')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Plan' })).toBeVisible();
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

  it('passes empty and reversed ranges to the server without client date calculations', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByText('No calendar entries.');

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-31' } });
    await waitFor(() =>
      expect(api.listCalendar).toHaveBeenCalledWith(
        'ws-1',
        '2026-12-31',
        expect.any(String),
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-01-01' } });
    await waitFor(() =>
      expect(api.listCalendar).toHaveBeenCalledWith(
        'ws-1',
        '2026-12-31',
        '2026-01-01',
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    await waitFor(() =>
      expect(api.listCalendar).toHaveBeenCalledWith(
        'ws-1',
        '',
        '2026-01-01',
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
    const initialSignal = api.listCalendar.mock.calls[0]?.[3] as AbortSignal;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(2));
    expect(initialSignal.aborted).toBe(true);
    const staleSignal = api.listCalendar.mock.calls[1]?.[3] as AbortSignal;
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2020-02-01' } });
    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(3));
    expect(staleSignal.aborted).toBe(true);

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

  it.each([320, 820, 2560])(
    'keeps ready-state controls and results available at %i CSS px',
    async (width) => {
      locale.value = 'tr';
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      api.listCalendar.mockResolvedValue({
        items: [
          {
            batch_id: `batch-${width}`,
            code: 'B-RESP',
            name: 'Uzun Parti Adi',
            planned_date: '2026-03-12',
            stage: 'planned',
            steps: [],
          },
        ],
      });
      render(<CalendarScreen workspaceId="ws-1" />);

      expect(await screen.findByText('Uzun Parti Adi')).toBeInTheDocument();
      expect(screen.getByTestId('calendar-screen')).toHaveAttribute('data-state', 'ready');
      expect(screen.getByLabelText('Başlangıç')).toBeVisible();
      expect(screen.getByLabelText('Bitiş')).toBeVisible();
      expect(screen.getByRole('region', { name: '12 Mar 2026' })).toBeVisible();
    },
  );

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
    await screen.findByRole('option', { name: 'House IPA (approved)' });
    fireEvent.change(screen.getByLabelText('Recipe'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByText('Oct 30, 2026')).toBeInTheDocument();
    expect(screen.getAllByText('14')).toHaveLength(2);
  });

  it('replaces the previous backward plan result', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    api.createBackwardPlan
      .mockResolvedValueOnce({
        brew_date: '2026-10-30',
        conditioning_days: 14,
        fermentation_days: 14,
        ready_date: '2026-11-27',
        stages: [],
      })
      .mockResolvedValueOnce({
        brew_date: '2026-10-31',
        conditioning_days: 21,
        fermentation_days: 10,
        ready_date: '2026-11-28',
        stages: [],
      });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByRole('option', { name: 'House IPA (approved)' });
    fireEvent.change(screen.getByLabelText('Recipe'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByText('Oct 30, 2026')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-28' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByText('Oct 31, 2026')).toBeInTheDocument();
    expect(screen.queryByText('Oct 30, 2026')).not.toBeInTheDocument();
    expect(api.createBackwardPlan).toHaveBeenNthCalledWith(2, 'ws-1', {
      recipe_version_id: 'rv-1',
      ready_date: '2026-11-28',
    });
  });

  it('validates backward plan fields', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByText('No calendar entries.');
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
    expect(api.createBackwardPlan).not.toHaveBeenCalled();
  });

  it('shows backward plan API errors', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    api.createBackwardPlan.mockRejectedValue(new Error('failed'));
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByRole('option', { name: 'House IPA (approved)' });
    fireEvent.change(screen.getByLabelText('Recipe'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
    expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
  });
});
