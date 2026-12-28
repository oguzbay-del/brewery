import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TankPlanScreen } from './TankPlanScreen';
import { getTankPlan, removePlannedPlacement, type TankPlan, type TankPlanEntry } from './api';
import { bar, lanes } from './layout';
import { tankPlanText } from './text';

vi.mock('./api');

const read = vi.mocked(getTankPlan);
const remove = vi.mocked(removePlannedPlacement);
const text = tankPlanText();

function entry(values: Partial<TankPlanEntry>): TankPlanEntry {
  return {
    occupancy_id: 'o1',
    vessel_id: 'v1',
    batch_id: 'b1',
    batch_name: 'Pale ale',
    stage: 'fermenting',
    planned: false,
    volume_l: 800,
    start_date: '2027-01-07',
    end_date: '2027-01-18',
    open: true,
    end_known: true,
    ...values,
  };
}

const planned = entry({
  occupancy_id: 'o2',
  batch_id: 'b2',
  batch_name: 'Saison',
  stage: 'planned',
  planned: true,
  start_date: '2027-01-16',
  end_date: '2027-01-30',
  open: false,
});

const plan: TankPlan = {
  from: '2027-01-04',
  days: 28,
  today: '2027-01-11',
  vessels: [
    { vessel_id: 'v1', name: 'FV-1', kind: 'fermenter', capacity_l: 1000 },
    { vessel_id: 'v2', name: 'BBT-1', kind: 'brite', capacity_l: 1000 },
  ],
  entries: [entry({}), planned],
  cleanings: [{ vessel_id: 'v2', date: '2027-01-05' }],
  conflicts: [
    {
      vessel_id: 'v1',
      start_date: '2027-01-16',
      end_date: '2027-01-18',
      occupancy_ids: ['o1', 'o2'],
    },
  ],
  summary: {
    vessel_count: 2,
    occupied_count: 1,
    occupied_volume_l: 800,
    capacity_l: 2000,
    fill_percent: 40,
    free_soon: ['FV-1'],
  },
};

function renderScreen(canPlan = true) {
  return render(<TankPlanScreen workspaceId="w" allowed canPlan={canPlan} />);
}

describe('TankPlanScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    read.mockResolvedValue(plan);
  });
  afterEach(cleanup);

  it('shows the tanks, the entries and the conflict', async () => {
    renderScreen();
    expect(await screen.findByRole('link', { name: 'FV-1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'BBT-1' })).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: text.conflicts })).toHaveTextContent('FV-1');
    expect(screen.getByRole('button', { name: text.add })).toBeInTheDocument();
  });

  it('filters the tanks and reads again for another range', async () => {
    renderScreen();
    await screen.findByRole('link', { name: 'FV-1' });
    fireEvent.click(screen.getByRole('radio', { name: text.filters.free }));
    expect(screen.queryByRole('link', { name: 'FV-1' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'BBT-1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.later }));
    await waitFor(() =>
      expect(read).toHaveBeenLastCalledWith('w', '2027-01-11', 28, expect.any(AbortSignal)),
    );
  });

  it('removes a planned entry', async () => {
    remove.mockResolvedValue(undefined);
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: /^Saison,/ }));
    fireEvent.click(screen.getByRole('button', { name: text.remove }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('w', 'v1', 'o2'));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  it('offers no change without the planning permission', async () => {
    renderScreen(false);
    fireEvent.click(await screen.findByRole('button', { name: /^Saison,/ }));
    expect(screen.queryByRole('button', { name: text.remove })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.add })).not.toBeInTheDocument();
  });
});

describe('tank plan layout', () => {
  it('cuts a bar at the range and drops a bar outside it', () => {
    expect(bar('2027-01-01', 10, '2026-12-30', '2027-01-06')).toEqual({ left: 0, width: 50 });
    expect(bar('2027-01-01', 10, '2027-02-01', '2027-02-03')).toBeNull();
  });

  it('puts overlapping entries of one tank into two lanes', () => {
    expect(lanes([planned, entry({})]).map((item) => item.lane)).toEqual([0, 1]);
  });
});
