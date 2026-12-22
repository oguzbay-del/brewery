import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';

vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

const api = vi.hoisted(() => ({
  createExport: vi.fn(),
  getExport: vi.fn(),
}));
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), ...api }));

import { ExportAction } from './ExportAction';
import { exportText } from './text';

const text = exportText();

function job(status: string, download: unknown = null) {
  return {
    id: 'job-1',
    scope: 'recipe',
    scope_id: 'r1',
    format: 'beerxml',
    status,
    error: null,
    size_bytes: null,
    expires_at: null,
    created_at: '2026-12-21T10:00:00Z',
    download,
  };
}

const link = { url: 'https://files.example.test/x?sig=abc', expires_at: '2026-12-21T10:30:00Z' };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('ExportAction', () => {
  it('queues a recipe export, waits for the worker and shows the download link', async () => {
    api.createExport.mockResolvedValue(job('queued'));
    api.getExport.mockResolvedValueOnce(job('running')).mockResolvedValueOnce(job('done', link));
    render(<ExportAction workspaceId="w" scope="recipe" scopeId="r1" pollIntervalMs={1} />);

    fireEvent.click(screen.getByRole('radio', { name: 'BeerJSON' }));
    fireEvent.click(screen.getByRole('button', { name: text.start }));

    const anchor = await screen.findByRole('link', { name: text.download });
    expect(anchor).toHaveAttribute('href', link.url);
    expect(api.createExport).toHaveBeenCalledWith(
      'w',
      { scope: 'recipe', format: 'beerjson', scope_id: 'r1' },
      expect.anything(),
    );
    expect(api.getExport).toHaveBeenCalledTimes(2);
    expect(api.getExport.mock.calls[0]?.slice(0, 2)).toEqual(['w', 'job-1']);
  });

  it('sends the batch date range as day bounds', async () => {
    api.createExport.mockResolvedValue({ ...job('done', link), scope: 'batch' });
    render(<ExportAction workspaceId="w" scope="batch" scopeId="b1" pollIntervalMs={1} />);

    fireEvent.change(screen.getByLabelText(text.from), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText(text.to), { target: { value: '2026-12-10' } });
    fireEvent.click(screen.getByRole('button', { name: `${text.start} (CSV)` }));

    expect(await screen.findByRole('link', { name: text.download })).toBeInTheDocument();
    const body = api.createExport.mock.calls[0]?.[1] as Record<string, string>;
    expect(body.scope).toBe('batch');
    expect(body.format).toBe('csv');
    expect(body.scope_id).toBe('b1');
    expect(body.from).toBe(new Date('2026-12-01T00:00:00').toISOString());
    expect(body.to).toBe(new Date('2026-12-10T23:59:59.999').toISOString());
    expect(api.getExport).not.toHaveBeenCalled();
  });

  it('refuses a from date after the to date', async () => {
    render(<ExportAction workspaceId="w" scope="batch" scopeId="b1" />);
    fireEvent.change(screen.getByLabelText(text.from), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText(text.to), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: `${text.start} (CSV)` }));
    expect(await screen.findByText(text.dateOrder)).toBeInTheDocument();
    expect(api.createExport).not.toHaveBeenCalled();
  });

  it('explains the once-a-day limit and the step-up of the full export', async () => {
    api.createExport.mockRejectedValueOnce(
      new ApiError(429, {
        code: 'rate_limited',
        errors: [{ field: '/scope', code: 'full_export_once_per_day' }],
      } as never),
    );
    render(<ExportAction workspaceId="w" scope="workspace" pollIntervalMs={1} />);
    const button = screen.getByRole('button', { name: `${text.start} (ZIP)` });
    fireEvent.click(button);
    expect(await screen.findByText(text.oncePerDay)).toBeInTheDocument();
    expect(api.createExport.mock.calls[0]?.[1]).toEqual({ scope: 'workspace', format: 'zip' });

    api.createExport.mockRejectedValueOnce(
      new ApiError(403, { code: 'step_up_required', errors: [] } as never),
    );
    fireEvent.click(button);
    expect(await screen.findByText(text.stepUp)).toBeInTheDocument();
  });

  it('reports a failed job and a job that does not finish in time', async () => {
    api.createExport.mockResolvedValueOnce(job('failed'));
    render(
      <ExportAction workspaceId="w" scope="recipe" scopeId="r1" pollIntervalMs={1} maxPolls={2} />,
    );
    fireEvent.click(screen.getByRole('button', { name: text.start }));
    expect(await screen.findByText(text.failed)).toBeInTheDocument();

    api.createExport.mockResolvedValueOnce(job('queued'));
    api.getExport.mockResolvedValue(job('running'));
    fireEvent.click(screen.getByRole('button', { name: text.start }));
    expect(await screen.findByText(text.stillWorking)).toBeInTheDocument();
    expect(api.getExport).toHaveBeenCalledTimes(2);
  });
});
