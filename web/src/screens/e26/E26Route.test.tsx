import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { resolveLocale, translate } from '../../i18n/catalog';
import {
  createReportRun,
  getReportRun,
  listReportDefinitions,
  type ReportDefinitionList,
  type ReportRun,
} from './api';
import { E26Route } from './E26Route';
import { e26Text, e26Titles } from './text';

vi.mock('./api');
const list = vi.mocked(listReportDefinitions);
const create = vi.mocked(createReportRun);
const read = vi.mocked(getReportRun);
const text = e26Text();
const definitions: ReportDefinitionList = {
  items: [
    {
      id: 'production-summary',
      kind: 'dashboard',
      title: 'Production summary',
      formats: ['json', 'csv'],
      parameters: [
        { name: 'from', type: 'date', required: true },
        { name: 'to', type: 'date', required: true },
      ],
    },
  ],
};
const queued: ReportRun = {
  id: 'run-a',
  definition_id: 'production-summary',
  status: 'queued',
  format: 'json',
  created_at: '2026-12-21T14:00:00Z',
};
const running: ReportRun = { ...queued, status: 'running' };
const done: ReportRun = {
  ...queued,
  status: 'done',
  widgets: [
    { id: 'batch_count', kind: 'metric', title: 'Batches', value: 3 },
    {
      id: 'status_counts',
      kind: 'breakdown',
      title: 'Batches by status',
      items: [{ status: 'fermenting', count: 2 }],
    },
  ],
  download: {
    url: 'https://files.example.test/summary.json',
    expires_at: '2026-12-22T14:00:00Z',
  },
};

async function flush() {
  await act(async () => {});
}

describe('E26Route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('waits for the definition, creates one dated run, polls, and shows the server result', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 21, 12));
    list.mockResolvedValueOnce(definitions);
    create.mockResolvedValueOnce(queued);
    read.mockResolvedValueOnce(running).mockResolvedValueOnce(done);
    render(<E26Route workspaceId="w" />);
    expect(screen.getByText(text.loadingTitle)).toBeVisible();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: text.regulatoryAction }));
    await flush();
    expect(create).toHaveBeenCalledExactlyOnceWith(
      'w',
      {
        definition_id: 'production-summary',
        parameters: { from: '2026-12-21', to: '2026-12-21' },
        format: 'json',
      },
      { signal: expect.any(AbortSignal), idempotencyKey: expect.any(String) },
    );
    expect(read).not.toHaveBeenCalled();
    expect(
      within(screen.getByRole('region', { name: text.details })).getByRole('status'),
    ).toHaveTextContent(text.queued);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(
      within(screen.getByRole('region', { name: text.details })).getByRole('status'),
    ).toHaveTextContent(text.running);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Batches')).toBeVisible();
    expect(screen.getByText('Fermenting: 2')).toBeVisible();
    expect(screen.getByRole('link', { name: text.download })).toHaveAttribute(
      'href',
      done.download?.url,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(70_000);
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('validates a custom range before sending the exact calendar dates', async () => {
    list.mockResolvedValue(definitions);
    create.mockResolvedValueOnce(done);
    render(<E26Route workspaceId="w" />);
    await screen.findByRole('button', { name: text.regulatoryAction });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.periodLabel) }));
    fireEvent.click(screen.getByRole('option', { name: text.custom }));
    const button = screen.getByRole('button', { name: text.regulatoryAction });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.dateFrom), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText(text.dateTo), { target: { value: '2026-12-19' } });
    expect(screen.getByText(text.invalidRange)).toBeVisible();
    expect(button).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(text.dateTo), { target: { value: '2026-12-24' } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(await screen.findByText('Batches')).toBeVisible();
    expect(create.mock.calls[0]?.[1]?.parameters).toEqual({ from: '2026-12-20', to: '2026-12-24' });
  });

  it('shows an empty state when there is no supported production summary', async () => {
    list.mockResolvedValueOnce({ items: [] });
    render(<E26Route workspaceId="w" />);
    expect(await screen.findByText(text.unavailable)).toBeVisible();
    expect(create).not.toHaveBeenCalled();
  });

  it('retries a failed definition request and renders permissions separately', async () => {
    list
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockRejectedValueOnce(new ApiError(403, null));
    render(<E26Route workspaceId="w" />);
    expect(await screen.findByText(text.errorTitle)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.permissionTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.retry })).not.toBeInTheDocument();
  });

  it('aborts old polling at a workspace change, even if an old GET resolves later', async () => {
    vi.useFakeTimers();
    list.mockResolvedValue(definitions);
    create.mockResolvedValueOnce(queued);
    let finish!: (run: ReportRun) => void;
    read.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { rerender } = render(<E26Route workspaceId="a" />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: text.regulatoryAction }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    const signal = read.mock.calls[0]?.[2]?.signal;
    rerender(<E26Route workspaceId="b" />);
    await flush();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      finish(done);
      await vi.advanceTimersByTimeAsync(62_000);
    });
    expect(screen.queryByText('Batches')).not.toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('ends polling after 60 seconds and resumes the same queued run without a new POST', async () => {
    vi.useFakeTimers();
    list.mockResolvedValue(definitions);
    create.mockResolvedValueOnce(queued);
    read.mockResolvedValue(running);
    render(<E26Route workspaceId="w" />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: text.regulatoryAction }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(text.timeout);
    const count = read.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(read).toHaveBeenCalledTimes(count);
    read.mockResolvedValueOnce(done);
    fireEvent.click(screen.getByRole('button', { name: text.check }));
    await flush();
    expect(read).toHaveBeenLastCalledWith('w', queued.id, { signal: expect.any(AbortSignal) });
    expect(create).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Batches')).toBeVisible();
  });

  it('reuses the create key for a retry when the first response is ambiguous', async () => {
    list.mockResolvedValue(definitions);
    create.mockRejectedValueOnce(new Error('connection reset')).mockResolvedValueOnce(done);
    render(<E26Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.regulatoryAction }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.retryPending);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.periodLabel) }));
    expect(screen.queryByRole('option', { name: text.week })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('option', { name: text.today }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: new RegExp(text.periodLabel) })).toHaveTextContent(
      text.today,
    );
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText('Batches')).toBeVisible();
    expect(create.mock.calls[0]?.[2]?.idempotencyKey).toBe(
      create.mock.calls[1]?.[2]?.idempotencyKey,
    );
  });

  it('shows the Turkish name of each known report and widget id', () => {
    const tr = e26Titles('tr');
    expect(tr.report('production-summary', 'server')).toBe('Üretim özeti');
    expect(tr.report('batch_count', 'server')).toBe('Parti sayısı');
    expect(tr.report('total_volume_l', 'server')).toBe('Toplam hacim');
    expect(tr.report('status_counts', 'server')).toBe('Duruma göre partiler');
    const en = e26Titles('en');
    expect(en.report('production-summary', 'server')).toBe('Production summary');
    expect(en.report('batch_count', 'server')).toBe('Batches');
    expect(en.report('total_volume_l', 'server')).toBe('Volume');
    expect(en.report('status_counts', 'server')).toBe('Batches by status');
  });

  it('shows the server title for an id that has no local name', async () => {
    expect(e26Titles('tr').report('mystery_widget', 'Server title')).toBe('Server title');
    expect(e26Titles('en').report('mystery_widget', 'Server title')).toBe('Server title');
    list.mockResolvedValue(definitions);
    create.mockResolvedValueOnce({
      ...done,
      widgets: [
        { id: 'mystery_widget', kind: 'metric', title: 'Server metric', value: 1 },
        {
          id: 'status_counts',
          kind: 'breakdown',
          title: 'Batches by status',
          items: [{ status: 'mystery_status', count: 4 }],
        },
      ],
    });
    render(<E26Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.regulatoryAction }));
    expect(await screen.findByText('Server metric')).toBeVisible();
    expect(screen.getByText('Batches by status')).toBeVisible();
    expect(screen.getByText('mystery_status: 4')).toBeVisible();
  });

  it('shows the Turkish name of each known batch status and keeps an unknown code', () => {
    const tr = e26Titles('tr');
    expect(tr.batchStatus('planned')).toBe('Planlı');
    expect(tr.batchStatus('brewing')).toBe('Demlemede');
    expect(tr.batchStatus('fermenting')).toBe('Fermantasyonda');
    expect(tr.batchStatus('conditioning')).toBe('Olgunlaşmada');
    expect(tr.batchStatus('packaging')).toBe('Paketlemede');
    expect(tr.batchStatus('completed')).toBe('Tamamlandı');
    expect(tr.batchStatus('cancelled')).toBe('İptal');
    expect(tr.batchStatus('mystery_status')).toBe('mystery_status');
    expect(e26Titles('en').batchStatus('fermenting')).toBe('Fermenting');
  });
});

it('links to the lot traceability and the cost report', async () => {
  list.mockResolvedValue(definitions);
  render(<E26Route workspaceId="workspace-links" />);
  await flush();
  expect(
    screen.getByRole('link', { name: translate('ui.reports.cost_report', resolveLocale()) }),
  ).toHaveAttribute('href', '#/production/costs');
  expect(
    screen.getByRole('link', {
      name: translate('ui.reports.lot_traceability_report', resolveLocale()),
    }),
  ).toHaveAttribute('href', '#/stock/inventory');
});
