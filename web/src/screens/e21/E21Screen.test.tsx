import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E21Screen } from './E21Screen';
import type { E21ScreenProps, E21Text } from './E21Screen';

const text: E21Text = {
  title: 'T-title',
  description: 'T-desc',
  loadingTitle: 'T-loading',
  errorTitle: 'T-error',
  errorDescription: 'T-error-desc',
  retryLabel: 'T-retry',
  permissionTitle: 'T-denied',
  permissionDescription: 'T-denied-desc',
  specTitle: 'T-spec',
  specTableLabel: 'T-spec-table',
  specEmptyTitle: 'T-spec-empty',
  specEmptyDescription: 'T-spec-empty-d',
  labTitle: 'T-lab',
  labTableLabel: 'T-lab-table',
  labEmptyTitle: 'T-lab-empty',
  labEmptyDescription: 'T-lab-empty-d',
  releaseTitle: 'T-release',
  releaseTableLabel: 'T-release-table',
  releaseEmptyTitle: 'T-release-empty',
  releaseEmptyDescription: 'T-release-empty-d',
  searchLabel: 'T-search',
  statusFilterLabel: 'T-status-filter',
  statusFilterAll: 'T-all',
  releaseAction: 'T-do-release',
  holdAction: 'T-do-hold',
  columns: {
    parameter: 'C-param',
    target: 'C-target',
    min: 'C-min',
    max: 'C-max',
    unit: 'C-unit',
    lot: 'C-lot',
    value: 'C-value',
    result: 'C-result',
    measuredOn: 'C-measured',
    product: 'C-product',
    status: 'C-status',
    decidedOn: 'C-decided',
    actions: 'C-actions',
  },
  releaseStatus: {
    pending: 'S-pending',
    released: 'S-released',
    held: 'S-held',
    rejected: 'S-rej',
  },
  labStatus: { pass: 'L-pass', fail: 'L-fail', pending: 'L-pending' },
};

const data: E21ScreenProps = {
  text,
  specs: [{ id: 's1', parameter: 'ABV', target: '5.0', min: '4.8', max: '5.2', unit: '%' }],
  labResults: [
    {
      id: 'l1',
      lot: 'LOT-1',
      parameter: 'ABV',
      value: '5.1',
      unit: '%',
      status: 'pass',
      measuredOn: '2026-12-01',
    },
    {
      id: 'l2',
      lot: 'LOT-2',
      parameter: 'pH',
      value: '4.9',
      unit: '',
      status: 'fail',
      measuredOn: '2026-12-02',
    },
  ],
  releases: [
    { id: 'r1', lot: 'LOT-1', product: 'Pale', status: 'pending', decidedOn: '' },
    { id: 'r2', lot: 'LOT-2', product: 'Stout', status: 'held', decidedOn: '2026-12-02' },
  ],
};

afterEach(cleanup);

describe('E21Screen', () => {
  it('renders spec, lab and release tables', () => {
    render(<E21Screen {...data} />);
    expect(screen.getByRole('heading', { level: 1, name: 'T-title' })).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'T-spec-table' })).toBeTruthy();
    const lab = screen.getByRole('grid', { name: 'T-lab-table' });
    expect(within(lab).getByText('L-fail')).toBeTruthy();
    expect(
      within(screen.getByRole('grid', { name: 'T-release-table' })).getByText('S-held'),
    ).toBeTruthy();
  });

  it('shows loading, error and permission states', () => {
    const retry = vi.fn();
    const { rerender } = render(<E21Screen {...data} state="loading" />);
    expect(screen.getByText('T-loading')).toBeTruthy();
    rerender(<E21Screen {...data} state="error" onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'T-retry' }));
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(<E21Screen {...data} state="permission" />);
    expect(screen.getByText('T-denied')).toBeTruthy();
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('shows empty states', () => {
    render(<E21Screen text={text} />);
    expect(screen.getByText('T-spec-empty')).toBeTruthy();
    expect(screen.getByText('T-lab-empty')).toBeTruthy();
    expect(screen.getByText('T-release-empty')).toBeTruthy();
  });

  it('calls release and hold only for pending rows when allowed', () => {
    const onRelease = vi.fn();
    const onHold = vi.fn();
    const { rerender } = render(<E21Screen {...data} onRelease={onRelease} onHold={onHold} />);
    expect(screen.getAllByRole('button', { name: 'T-do-release' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'T-do-release' }));
    fireEvent.click(screen.getByRole('button', { name: 'T-do-hold' }));
    expect(onRelease).toHaveBeenCalledWith('r1');
    expect(onHold).toHaveBeenCalledWith('r1');
    rerender(<E21Screen {...data} canDecide={false} />);
    expect(screen.queryByRole('button', { name: 'T-do-release' })).toBeNull();
  });

  it('filters by search text', () => {
    render(<E21Screen {...data} />);
    fireEvent.change(screen.getByLabelText('T-search'), { target: { value: 'LOT-2' } });
    const lab = screen.getByRole('grid', { name: 'T-lab-table' });
    expect(within(lab).queryByText('LOT-1')).toBeNull();
    expect(within(lab).getByText('LOT-2')).toBeTruthy();
  });
});
