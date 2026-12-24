import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { setSessionLocale } from '../../i18n/catalog';
import { getTankTour, type TankTour } from './api';
import { E45Route } from './E45Route';
import { e45Text } from './text';

vi.mock('./api');
const text = e45Text('en');
const get = vi.mocked(getTankTour);
const date = '2026-12-21';

function tour(vessel_name: string): TankTour {
  return {
    date,
    items: [
      {
        vessel_id: 'v1',
        vessel_name,
        status: 'fermenting',
        batch_id: 'b1',
        batch_name: 'Pale Ale',
        days_in_vessel: 0,
        alerts: [{ code: 'temperature_high', severity: 'warning' }],
        next_task: {
          step_id: 'task-a',
          kind: 'conditioning',
          name: 'Check fermentation',
          planned_end_at: '2026-12-21T17:30:00Z',
        },
        last_measurement: { kind: 'temp_c', value: 21.3, unit: '°C', at: '2026-12-21T08:00:00Z' },
      },
    ],
  };
}

describe('E45 daily tank tour', () => {
  beforeEach(() => {
    get.mockReset();
    setSessionLocale('en');
  });
  afterEach(() => {
    cleanup();
    setSessionLocale(null);
    vi.restoreAllMocks();
  });

  it('renders server vessel data without computing summaries and forwards Print', async () => {
    get.mockResolvedValueOnce(tour('Tank A'));
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<E45Route workspaceId="w" date={date} />);
    expect(screen.getByText(text.loadingTitle)).toBeVisible();
    expect(await screen.findByRole('rowheader', { name: 'Tank A' })).toBeVisible();
    const table = within(screen.getByRole('grid', { name: text.tableLabel }));
    expect(table.getByText('Pale Ale')).toBeVisible();
    expect(table.getByText('Fermenting')).toBeVisible();
    expect(table.getByText('0')).toBeVisible();
    expect(table.getByText('21.3 °C')).toBeVisible();
    expect(table.getByText('Warning: temperature_high')).toBeVisible();
    expect(table.getByRole('columnheader', { name: text.columns.nextTask })).toBeVisible();
    const task = table.getByText('Check fermentation');
    expect(task).toBeVisible();
    const time = task.parentElement?.querySelector('time');
    expect(time).toHaveAttribute('datetime', '2026-12-21T17:30:00Z');
    expect(time).not.toBeEmptyDOMElement();
    expect(get).toHaveBeenCalledExactlyOnceWith('w', date, expect.any(AbortSignal));
    fireEvent.click(screen.getByRole('button', { name: text.printLabel }));
    expect(print).toHaveBeenCalledOnce();
  });

  it.each([
    ['en', /Tour date: December 22, 2026/],
    ['tr', /Tur tarihi: 22 Aralık 2026/],
  ] as const)(
    'shows the server calendar date in %s without moving it across time zones',
    async (locale, label) => {
      setSessionLocale(locale);
      get.mockResolvedValueOnce({ ...tour('Tank A'), date: '2026-12-22' });
      render(<E45Route workspaceId="w" date={date} />);
      expect(screen.queryByText(/Tour date:|Tur tarihi:/)).not.toBeInTheDocument();
      await screen.findByRole('rowheader', { name: 'Tank A' });
      const dateLine = screen.getByText(locale === 'tr' ? 'Tur tarihi:' : 'Tour date:');
      expect(dateLine).toHaveTextContent(label);
      expect(dateLine.querySelector('time')).toHaveAttribute('datetime', '2026-12-22');
    },
  );

  it('does not print a misleading date when the server date is malformed', async () => {
    get.mockResolvedValueOnce({ ...tour('Tank A'), date: '2026-02-31' });
    render(<E45Route workspaceId="w" date={date} />);
    expect(await screen.findByRole('rowheader', { name: 'Tank A' })).toBeVisible();
    expect(screen.queryByText(/Tour date:/)).not.toBeInTheDocument();
  });

  it('does not invent missing tasks or render a malformed planned end as a date', async () => {
    const value = tour('Tank A');
    const item = value.items[0]!;
    get.mockResolvedValueOnce({
      ...value,
      items: [
        { ...item, next_task: null },
        {
          ...item,
          vessel_id: 'v2',
          vessel_name: 'Tank B',
          next_task: { ...item.next_task!, planned_end_at: 'not-a-date' },
        },
      ],
    });
    render(<E45Route workspaceId="w" date={date} />);
    expect(await screen.findByText('Check fermentation')).toBeVisible();
    const first = screen.getByRole('row', { name: /Tank A/ });
    expect(within(first).getByText('–')).toBeVisible();
    expect(screen.getByText('Check fermentation').parentElement?.querySelector('time')).toBeNull();
  });

  it('shows the empty tour without Print', async () => {
    get.mockResolvedValueOnce({ date, items: [] });
    render(<E45Route workspaceId="w" date={date} />);
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.printLabel })).not.toBeInTheDocument();
  });

  it('offers a retry for a failed request', async () => {
    get.mockRejectedValueOnce(new ApiError(500, null)).mockResolvedValueOnce(tour('Tank B'));
    render(<E45Route workspaceId="w" date={date} />);
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.retryLabel }));
    expect(await screen.findByRole('rowheader', { name: 'Tank B' })).toBeVisible();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shows forbidden without retry or stale rows', async () => {
    get.mockRejectedValueOnce(new ApiError(403, null));
    render(<E45Route workspaceId="w" date={date} />);
    expect(await screen.findByText(text.permissionTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.retryLabel })).not.toBeInTheDocument();
  });

  it('clears previous rows and ignores the obsolete response when switching workspace or date', async () => {
    let finishOld!: (value: TankTour) => void;
    get
      .mockResolvedValueOnce(tour('Tank A'))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishOld = resolve;
        }),
      )
      .mockResolvedValueOnce(tour('Tank C'));
    const { rerender } = render(<E45Route workspaceId="a" date={date} />);
    expect(await screen.findByRole('rowheader', { name: 'Tank A' })).toBeVisible();
    rerender(<E45Route workspaceId="b" date={date} />);
    expect(screen.getByText(text.loadingTitle)).toBeVisible();
    expect(screen.queryByText('Tour date:')).not.toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'Tank A' })).not.toBeInTheDocument();
    rerender(<E45Route workspaceId="b" date="2026-12-22" />);
    expect(await screen.findByRole('rowheader', { name: 'Tank C' })).toBeVisible();
    expect(get.mock.calls[1]?.[2]?.aborted).toBe(true);
    expect(get.mock.calls[2]?.slice(0, 2)).toEqual(['b', '2026-12-22']);
    await act(async () => {
      finishOld(tour('Obsolete'));
    });
    expect(screen.getByRole('rowheader', { name: 'Tank C' })).toBeVisible();
    expect(screen.queryByRole('rowheader', { name: 'Obsolete' })).not.toBeInTheDocument();
  });
});
