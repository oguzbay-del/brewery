import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E19Screen, type E19ScreenProps, type E19ScreenText } from './index';

const text: E19ScreenText = {
  title: 't-title',
  description: 't-desc',
  dateLabel: 't-date',
  summaryTotalLabel: 't-total',
  summaryRunningLabel: 't-running',
  summaryPendingLabel: 't-pending',
  listHeading: 't-list',
  openStepLabel: 't-open',
  retryLabel: 't-retry',
  loadingTitle: 't-loading',
  loadingDescription: 't-loading-d',
  emptyTitle: 't-empty',
  emptyDescription: 't-empty-d',
  errorTitle: 't-error',
  errorDescription: 't-error-d',
  permissionTitle: 't-perm',
  permissionDescription: 't-perm-d',
};

const base: E19ScreenProps = {
  state: 'ready',
  text,
  dateValue: 'd-value',
  steps: [
    {
      id: 's1',
      batchCode: 'B-1',
      batchName: 'Pale',
      stageLabel: 'st',
      kindLabel: 'kd',
      name: 'Mash in',
      status: 'running',
      statusLabel: 'lbl-run',
      timeLabel: 'tm',
    },
    {
      id: 's2',
      batchCode: 'B-2',
      batchName: 'Stout',
      stageLabel: 'st',
      kindLabel: 'kd',
      name: 'Boil',
      status: 'pending',
      statusLabel: 'lbl-pend',
    },
  ],
  totalValue: '2',
  runningValue: '1',
  pendingValue: '1',
};

afterEach(cleanup);

describe('E19Screen', () => {
  it('renders summary and steps', () => {
    render(<E19Screen {...base} />);
    expect(screen.getByRole('heading', { level: 1, name: 't-title' })).toBeTruthy();
    expect(screen.getByText('Mash in')).toBeTruthy();
    expect(screen.getByText('Boil')).toBeTruthy();
    expect(screen.getByText('lbl-run')).toBeTruthy();
    expect(screen.getByText('t-total')).toBeTruthy();
  });

  it('calls onOpenStep', () => {
    const onOpenStep = vi.fn();
    render(<E19Screen {...base} onOpenStep={onOpenStep} />);
    fireEvent.click(screen.getAllByText('t-open')[0]!);
    expect(onOpenStep).toHaveBeenCalledWith(base.steps[0]);
  });

  it('renders loading', () => {
    render(<E19Screen {...base} state="loading" />);
    expect(screen.getByText('t-loading')).toBeTruthy();
    expect(screen.queryByText('Mash in')).toBeNull();
  });

  it('renders empty', () => {
    render(<E19Screen {...base} steps={[]} />);
    expect(screen.getByText('t-empty')).toBeTruthy();
  });

  it('renders error with retry', () => {
    const onRetry = vi.fn();
    render(<E19Screen {...base} state="error" onRetry={onRetry} />);
    fireEvent.click(screen.getByText('t-retry'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('renders permission', () => {
    render(<E19Screen {...base} state="permission" />);
    expect(screen.getByText('t-perm')).toBeTruthy();
    expect(screen.queryByText('Mash in')).toBeNull();
  });
});
