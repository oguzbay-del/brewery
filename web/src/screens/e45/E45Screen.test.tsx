import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E45Screen, type E45TankRow, type E45Text } from './index';

const text: E45Text = {
  title: 'T-title',
  description: 'T-desc',
  tableLabel: 'T-table',
  printLabel: 'T-print',
  columns: {
    tank: 'C-tank',
    batch: 'C-batch',
    stage: 'C-stage',
    temperature: 'C-temp',
    gravity: 'C-gravity',
    pressure: 'C-pressure',
    note: 'C-note',
  },
  loadingTitle: 'T-loading',
  emptyTitle: 'T-empty',
  errorTitle: 'T-error',
  retryLabel: 'T-retry',
  permissionTitle: 'T-denied',
};

const rows: E45TankRow[] = [
  {
    id: '1',
    tank: 'FV-1',
    batch: 'B-10',
    stage: 'S-ferm',
    temperature: '18.5',
    gravity: '1.012',
    pressure: '0.2',
    note: 'N-ok',
  },
];

afterEach(cleanup);

describe('E45Screen', () => {
  it('renders rows and summaries from props', () => {
    render(<E45Screen text={text} rows={rows} summaries={[{ label: 'S-open', value: '3' }]} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'T-table' })).toBeTruthy();
    expect(screen.getByText('FV-1')).toBeTruthy();
    expect(screen.getByText('S-open')).toBeTruthy();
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
