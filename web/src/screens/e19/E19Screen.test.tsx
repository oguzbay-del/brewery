import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E19Screen, type E19ScreenProps, type E19ScreenText } from './index';

const text: E19ScreenText = {
  title: 't-title',
  description: 't-desc',
  dateLabel: 't-date',
  brewDaysHeading: 't-brew',
  activeBatchesHeading: 't-batch',
  dueStepsHeading: 't-step',
  openStepLabel: 't-open',
  checklistsHeading: 't-lists',
  checklistsHint: 't-lists-hint',
  openChecklistsLabel: 't-lists-open',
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
  brewDays: [{ id: 'b1', dateLabel: 'Mon 1', summaryLabel: '2 batches' }],
  activeBatches: [{ id: 'a1', code: 'B-1', name: 'Pale', stageLabel: 'Fermenting' }],
  dueSteps: [
    {
      id: 's1',
      batchCode: 'B-1',
      batchName: 'Pale',
      stageLabel: 'Sacc',
      kindLabel: 'Mash',
      name: 'Mash in',
      status: 'running',
      statusLabel: 'lbl-run',
      timeLabel: 'tm',
    },
  ],
};

afterEach(cleanup);

describe('E19Screen', () => {
  it('renders brew days, active batches and due steps', () => {
    render(<E19Screen {...base} />);
    expect(screen.getByRole('heading', { level: 1, name: 't-title' })).toBeTruthy();
    expect(screen.getByText('t-brew')).toBeTruthy();
    expect(screen.getByText('t-batch')).toBeTruthy();
    expect(screen.getByText('t-step')).toBeTruthy();
    expect(screen.getByText('Mon 1')).toBeTruthy();
    expect(screen.getByText('2 batches')).toBeTruthy();
    expect(screen.getByText('Mash in')).toBeTruthy();
    expect(screen.getByText('lbl-run')).toBeTruthy();
  });

  it('calls onOpenStep', () => {
    const onOpenStep = vi.fn();
    render(<E19Screen {...base} onOpenStep={onOpenStep} />);
    fireEvent.click(screen.getByText('t-open'));
    expect(onOpenStep).toHaveBeenCalledWith(base.dueSteps[0]);
  });

  it('renders loading', () => {
    render(<E19Screen {...base} state="loading" />);
    expect(screen.getByText('t-loading')).toBeTruthy();
    expect(screen.queryByText('Mash in')).toBeNull();
  });

  it('renders empty when all groups are empty', () => {
    render(<E19Screen {...base} brewDays={[]} activeBatches={[]} dueSteps={[]} />);
    expect(screen.getByText('t-empty')).toBeTruthy();
    expect(screen.queryByText('Mash in')).toBeNull();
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
