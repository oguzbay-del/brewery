import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { getLocale } from '../../i18n/locale';
import ProductionBoard, { type ProductionBoardLabels } from './ProductionBoard';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => ({ apiFetch }));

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
  dataStale: (time) => `Data is old · ${time}`,
  gravity: (sg) => `SG ${sg}`,
  temperature: (celsius) => `${celsius} °C`,
  day: (day) => `Day ${day}`,
  due: (time) => `Due ${time}`,
  emptyTank: 'Empty',
  batchStages: { brewing: 'Brewing', on_hold: 'On hold' },
  cleaningStatuses: { clean: 'Clean' },
};

beforeEach(() => {
  apiFetch.mockReset();
});
afterEach(() => cleanup());

const emptyBoard = { columns: [], unassigned_vessels: [] };
const ale = { batch_id: 'b1', recipe_name: 'Ale', day: 1 };
const board = {
  columns: [
    {
      stage: 'brewing',
      batches: [
        { ...ale, vessel: { id: 'v2', name: 'Tank B' }, next_step: 'Cool' },
        { ...ale, vessel: { id: 'v1', name: 'Tank A' } },
      ],
    },
    { stage: 'future', batches: [] },
  ],
  unassigned_vessels: [{ id: 'v3', name: 'Tank C' }],
};

describe('ProductionBoard', () => {
  it('shows a batch on hold in its own column and not in its stage', async () => {
    apiFetch.mockResolvedValue({
      ...emptyBoard,
      columns: [
        { stage: 'brewing', batches: [ale, { ...ale, batch_id: 'b2', on_hold: true }] },
        { stage: 'fermenting', batches: [{ ...ale, batch_id: 'b3', on_hold: true }] },
      ],
    });
    render(<ProductionBoard workspaceId="w" allowed labels={labels} />);
    const held = (await screen.findByRole('heading', { name: 'On hold' })).closest('section')!;
    expect(within(held).getAllByText('Ale')).toHaveLength(2);
    const brewing = screen.getByRole('heading', { name: 'Brewing' }).closest('section')!;
    expect(within(brewing).getAllByText('Ale')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
  });

  it('uses one workspace aggregate and keeps split rows and stage order', async () => {
    apiFetch.mockResolvedValue(board);
    render(<ProductionBoard workspaceId="ws 1" allowed labels={labels} />);
    const rows = await screen.findAllByText('Ale');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!.closest('li')!).getByText('Tank B')).toBeInTheDocument();
    expect(within(rows[0]!.closest('li')!).getByText('Cool')).toBeInTheDocument();
    expect(within(rows[0]!.closest('li')!).getByText('Day 1')).toBeInTheDocument();
    expect(screen.getByText('Empty')).toBeInTheDocument();
    expect(within(rows[1]!.closest('li')!).getByText('Tank A')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual([
      'Brewing',
      'Unknown',
    ]);
    expect(screen.getByText('Tank C')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/production/board', {
      signal: expect.any(AbortSignal),
    });
  });

  it('shows a retry control for a request error and both empty states after retry', async () => {
    apiFetch.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(emptyBoard);
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    expect(await screen.findByText('Could not load')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No vessels')).toBeInTheDocument();
    expect(screen.getByText('No batches')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it('does not request data without host access and never falls back on 403', async () => {
    const view = render(<ProductionBoard workspaceId="ws" allowed={false} labels={labels} />);
    expect(screen.getByText('Access denied')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
    apiFetch.mockRejectedValue(new ApiError(403, null));
    view.rerender(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    await waitFor(() => expect(screen.getByText('Access denied')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it('clears rendered rows immediately when switching workspace', async () => {
    apiFetch.mockResolvedValueOnce(board).mockImplementationOnce(() => new Promise(() => {}));
    const view = render(<ProductionBoard workspaceId="old" allowed labels={labels} />);
    expect(await screen.findByText('Tank C')).toBeInTheDocument();
    view.rerender(<ProductionBoard workspaceId="new" allowed labels={labels} />);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByText('Tank C')).not.toBeInTheDocument();
  });

  it('aborts and ignores a pending response belonging to the previous workspace', async () => {
    let resolveOld: (value: typeof board) => void = () => {};
    apiFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    apiFetch.mockResolvedValueOnce(emptyBoard);
    const view = render(<ProductionBoard workspaceId="old" allowed labels={labels} />);
    view.rerender(<ProductionBoard workspaceId="new" allowed labels={labels} />);
    expect(apiFetch.mock.calls[0]?.[1].signal.aborted).toBe(true);
    expect(await screen.findByText('No vessels')).toBeInTheDocument();
    await act(async () => resolveOld(board));
    expect(screen.queryByText('Tank C')).not.toBeInTheDocument();
  });

  it('shows the last gravity and temperature, and nothing for an absent value', async () => {
    const rows = [
      { recipe_name: 'Both', last_gravity_sg: 1.012, last_temperature_c: 0 },
      { recipe_name: 'Warm', last_gravity_sg: null, last_temperature_c: 19.5 },
      { recipe_name: 'None', last_gravity_sg: null, last_temperature_c: null },
      { recipe_name: 'Old server' },
    ];
    apiFetch.mockResolvedValue({
      columns: [
        { stage: 'brewing', batches: rows.map((row, i) => ({ ...ale, ...row, batch_id: `${i}` })) },
      ],
      unassigned_vessels: [],
    });
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    const card = async (name: string) => within((await screen.findByText(name)).closest('li')!);
    expect((await card('Both')).getByText('SG 1.012')).toBeInTheDocument();
    expect((await card('Both')).getByText('0 °C')).toBeInTheDocument();
    expect((await card('Warm')).getByText('19.5 °C')).toBeInTheDocument();
    for (const name of ['Warm', 'None', 'Old server'])
      expect((await card(name)).queryByText(/SG/)).not.toBeInTheDocument();
    for (const name of ['None', 'Old server'])
      expect((await card(name)).queryByText(/°C/)).not.toBeInTheDocument();
  });

  it.each([
    ['today, with the time only', new Date().toISOString(), { timeStyle: 'short' }],
    [
      'an earlier day, with the date',
      '2026-11-29T08:20:00Z',
      { dateStyle: 'medium', timeStyle: 'short' },
    ],
  ] as const)('marks only the batch with an old reading of %s', async (_name, at, format) => {
    const rows = [
      { ...ale, recipe_name: 'Old', last_reading_at: at, reading_stale: true },
      { ...ale, recipe_name: 'Fresh', last_reading_at: at, reading_stale: false },
    ];
    apiFetch.mockResolvedValue({
      columns: [
        { stage: 'brewing', batches: rows.map((row, i) => ({ ...row, batch_id: `${i}` })) },
      ],
      unassigned_vessels: [],
    });
    render(<ProductionBoard workspaceId="ws" allowed labels={labels} />);
    const time = new Intl.DateTimeFormat(getLocale(), format).format(new Date(at));
    const old = (await screen.findByText('Old')).closest('li')!;
    expect(within(old).getByText(`Data is old · ${time}`)).toBeInTheDocument();
    expect(old.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const fresh = screen.getByText('Fresh').closest('li')!;
    expect(within(fresh).queryByText(/Data is old/)).not.toBeInTheDocument();
  });
});
