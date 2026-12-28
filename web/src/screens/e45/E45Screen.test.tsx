import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E45Screen, type E45TankTourRow, type E45Text } from './index';

const text: E45Text = {
  title: 'T-title',
  description: 'T-desc',
  tableLabel: 'T-table',
  printLabel: 'T-print',
  columns: {
    vessel: 'C-vessel',
    batch: 'C-batch',
    daysInVessel: 'C-days',
    lastMeasurement: 'C-measurement',
    status: 'C-status',
    alerts: 'C-alerts',
  },
  loadingTitle: 'T-loading',
  emptyTitle: 'T-empty',
  emptyDescription: 'T-empty-desc',
  errorTitle: 'T-error',
  errorDescription: 'T-error-desc',
  retryLabel: 'T-retry',
  permissionTitle: 'T-denied',
};

const rows: E45TankTourRow[] = [
  {
    id: 'vessel-1',
    vesselName: 'FV-1',
    status: 'fermenting',
    batchName: 'Pale ale',
    daysInVessel: 4,
    lastMeasurement: {
      kind: 'gravity',
      value: 1.02,
      unit: 'SG',
      at: '2027-01-10T07:30:00Z',
    },
    alerts: [{ code: 'stale_measurement', severity: 'warning' }],
  },
];

afterEach(cleanup);

describe('E45Screen', () => {
  it('renders tank round rows and summaries from props', () => {
    render(<E45Screen text={text} rows={rows} summaries={[{ label: 'S-open', value: '3' }]} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'T-table' })).toBeTruthy();
    expect(screen.getByText('FV-1')).toBeTruthy();
    expect(screen.getByText('Pale ale')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByText('1.020 SG (gravity)')).toBeTruthy();
    expect(screen.getByText('fermenting')).toBeTruthy();
    expect(screen.getByText('warning: stale_measurement')).toBeTruthy();
    expect(screen.getByText('S-open')).toBeTruthy();
  });

  it('renders a dash when a row has no measurement or alert', () => {
    const empty: E45TankTourRow[] = [
      { id: 'vessel-2', vesselName: 'FV-2', status: 'clean', batchName: 'B-2', daysInVessel: 1 },
    ];
    render(<E45Screen text={text} rows={empty} />);
    expect(screen.getByText('FV-2')).toBeTruthy();
    expect(screen.getAllByText('-')).toHaveLength(2);
  });

  it('calls onPrint', () => {
    const onPrint = vi.fn();
    render(<E45Screen text={text} rows={rows} onPrint={onPrint} />);
    fireEvent.click(screen.getByRole('button', { name: 'T-print' }));
    expect(onPrint).toHaveBeenCalledTimes(1);
  });

  it('shows empty state', () => {
    render(<E45Screen text={text} rows={[]} />);
    expect(screen.getByText('T-empty')).toBeTruthy();
    expect(screen.getByText('T-empty-desc')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'T-print' })).toBeNull();
  });

  it('shows loading state', () => {
    render(<E45Screen text={text} state="loading" />);
    expect(screen.getByText('T-loading')).toBeTruthy();
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('shows error state and retries', () => {
    const onRetry = vi.fn();
    render(<E45Screen text={text} state="error" onRetry={onRetry} />);
    expect(screen.getByText('T-error')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'T-retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows permission state', () => {
    render(<E45Screen text={text} state="permission" rows={rows} />);
    expect(screen.getByText('T-denied')).toBeTruthy();
    expect(screen.queryByText('FV-1')).toBeNull();
  });
});
