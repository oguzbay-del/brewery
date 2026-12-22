import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HowCalculated, { type HowCalculatedLabels } from './HowCalculated';

const api = vi.hoisted(() => ({ getRecipeVersionCalculation: vi.fn() }));
vi.mock('./api', () => api);

const labels: HowCalculatedLabels = {
  title: 'How calculated',
  version: (number) => `Version ${number}`,
  loading: 'Loading',
  unavailable: 'No server calculation',
  error: 'Load failed',
  denied: 'Access denied',
  retry: 'Retry',
  batchVolume: 'Batch volume',
  boilTime: 'Boil time',
  efficiency: 'Efficiency',
  serverResult: 'Server result',
  source: 'Source',
  engineVersion: 'Engine',
  results: {
    og_sg: 'OG',
    fg_sg: 'FG',
    abv_pct: 'ABV',
    ibu: 'IBU',
    color_srm: 'Color',
    honey_pct: 'Honey',
    est_cells_ml: 'Cells / mL',
  },
  volumeUnit: 'L',
  timeUnit: 'min',
  percentUnit: '%',
};

beforeEach(() => api.getRecipeVersionCalculation.mockReset());
afterEach(cleanup);

describe('HowCalculated', () => {
  it('renders values returned by the server without client calculation', async () => {
    api.getRecipeVersionCalculation.mockResolvedValue({
      id: 'version',
      number: 3,
      status: 'approved',
      batch_volume_l: 23,
      boil_time_min: 60,
      efficiency_pct: 72,
      calc_summary: {
        og_sg: 1.052,
        fg_sg: 1.012,
        abv_pct: 5.4,
        ibu: 38.127,
        color_srm: 7.261,
        honey_pct: null,
        est_cells_ml: 0,
        source: 'engine',
        engine_version: '1.0.0',
        schema_version: 1,
      },
    });

    render(<HowCalculated workspaceId="workspace" versionId="version" canRead labels={labels} />);

    expect(await screen.findByText('1.052')).toBeInTheDocument();
    // IBU and SRM show one decimal.
    expect(screen.getByText('38.1')).toBeInTheDocument();
    expect(screen.getByText('7.3')).toBeInTheDocument();
    expect(screen.getByText('1.0.0')).toBeInTheDocument();
    expect(screen.queryByText('Honey')).not.toBeInTheDocument();
  });

  it('shows the explicit unavailable state when no summary exists', async () => {
    api.getRecipeVersionCalculation.mockResolvedValue({
      id: 'version',
      number: 1,
      status: 'draft',
      batch_volume_l: 20,
      boil_time_min: 60,
      efficiency_pct: 72,
      calc_summary: null,
    });

    render(<HowCalculated workspaceId="workspace" versionId="version" canRead labels={labels} />);

    expect(await screen.findByText(labels.unavailable)).toBeInTheDocument();
  });
});
