import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createReportRun,
  getReportRun,
  listReportDefinitions,
  type ReportDefinitionList,
  type ReportRun,
} from './api';
import { E26Screen, type E26ScreenProps, type E26Text } from './E26Screen';

vi.mock('./api', () => ({
  createReportRun: vi.fn(),
  getReportRun: vi.fn(),
  listReportDefinitions: vi.fn(),
}));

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

afterEach(() => {
  vi.resetAllMocks();
});

describe('E26Screen', () => {
  it('renders metrics, reports and regulatory section from props', () => {
    render(<E26Screen {...base} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByText('M-one')).toBeTruthy();
    expect(screen.getByText('R-one')).toBeTruthy();
    expect(screen.getByText('T-reg-desc')).toBeTruthy();
  });

  it('shows no metrics heading before a run has metrics', () => {
    render(<E26Screen {...base} metrics={[]} />);
    expect(screen.queryByRole('heading', { name: 'T-dash' })).toBeNull();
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

  it('starts a run and shows the status from report_run_get', async () => {
    const definitions: ReportDefinitionList = {
      items: [
        { id: 'reg-1', kind: 'regulatory', title: 'R-reg', parameters: [], formats: ['csv'] },
      ],
    };
    const queued: ReportRun = {
      id: 'run-1',
      definition_id: 'reg-1',
      format: 'csv',
      status: 'queued',
      created_at: '2026-01-01T00:00:00Z',
    };
    const done: ReportRun = { ...queued, status: 'done' };
    vi.mocked(listReportDefinitions).mockResolvedValue(definitions);
    vi.mocked(createReportRun).mockResolvedValue(queued);
    vi.mocked(getReportRun).mockResolvedValue(done);

    render(<E26Screen {...base} workspaceId="ws-1" />);
    await waitFor(() => {
      expect(listReportDefinitions).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'T-reg-action' }));
    expect(await screen.findByText('done')).toBeTruthy();
    expect(createReportRun).toHaveBeenCalledWith('ws-1', {
      definition_id: 'reg-1',
      parameters: {},
      format: 'csv',
    });
    expect(getReportRun).toHaveBeenCalledWith('ws-1', 'run-1');
    expect(screen.queryByText('queued')).toBeNull();
  });

  it('shows the error text when the server has no definition', async () => {
    vi.mocked(listReportDefinitions).mockResolvedValue({ items: [] });
    render(<E26Screen {...base} workspaceId="ws-1" />);
    await waitFor(() => {
      expect(listReportDefinitions).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'T-reg-action' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(createReportRun).not.toHaveBeenCalled();
  });
});
