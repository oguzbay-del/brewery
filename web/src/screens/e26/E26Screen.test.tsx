import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E26Screen, type E26ScreenProps, type E26Text } from './E26Screen';

const text: E26Text = {
  title: 'T-title',
  description: 'T-desc',
  dashboardTitle: 'T-dash',
  reportsTitle: 'T-reports',
  reportsLabel: 'T-reports-label',
  periodLabel: 'T-period',
  periodPlaceholder: 'T-pick',
  regulatoryTitle: 'T-reg',
  regulatoryDescription: 'T-reg-desc',
  regulatoryAction: 'T-reg-action',
  columnName: 'T-name',
  columnPeriod: 'T-col-period',
  columnStatus: 'T-status',
  columnUpdated: 'T-updated',
  columnActions: 'T-actions',
  openReport: 'T-open',
  loadingTitle: 'T-loading',
  loadingDescription: 'T-loading-d',
  emptyTitle: 'T-empty',
  emptyDescription: 'T-empty-d',
  errorTitle: 'T-error',
  errorDescription: 'T-error-d',
  retry: 'T-retry',
  permissionTitle: 'T-perm',
  permissionDescription: 'T-perm-d',
};

const base: E26ScreenProps = {
  text,
  metrics: [{ id: 'm1', label: 'M-one', value: '42', unit: 'u' }],
  reports: [
    { id: 'r1', name: 'R-one', period: '2026-Q1', status: 'S-ok', updatedAt: '2026-01-02' },
  ],
  periodOptions: [{ label: 'O-a', value: 'a' }],
  period: 'a',
};

describe('E26Screen', () => {
  it('renders metrics, reports and regulatory section from props', () => {
    render(<E26Screen {...base} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByText('M-one')).toBeTruthy();
    expect(screen.getByText('R-one')).toBeTruthy();
    expect(screen.getByText('T-reg-desc')).toBeTruthy();
  });

  it('calls handlers', () => {
    const open = vi.fn();
    const gen = vi.fn();
    render(<E26Screen {...base} onOpenReport={open} onGenerateRegulatory={gen} />);
    fireEvent.click(screen.getByRole('button', { name: 'T-open' }));
    fireEvent.click(screen.getByRole('button', { name: 'T-reg-action' }));
    expect(open).toHaveBeenCalledWith('r1');
    expect(gen).toHaveBeenCalled();
  });

  it('shows empty state when no reports', () => {
    render(<E26Screen {...base} reports={[]} />);
    expect(screen.getByText('T-empty')).toBeTruthy();
  });

  it('shows loading state', () => {
    render(<E26Screen {...base} state="loading" />);
    expect(screen.getByText('T-loading')).toBeTruthy();
    expect(screen.queryByText('M-one')).toBeNull();
  });

  it('shows error state with retry', () => {
    const retry = vi.fn();
    render(<E26Screen {...base} state="error" onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'T-retry' }));
    expect(retry).toHaveBeenCalled();
  });

  it('shows permission state', () => {
    render(<E26Screen {...base} state="permission" />);
    expect(screen.getByText('T-perm')).toBeTruthy();
    expect(screen.queryByText('R-one')).toBeNull();
  });
});
