import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ getOperatorToday: vi.fn() }));
const batches = vi.hoisted(() => ({ listBatches: vi.fn() }));
vi.mock('./api', () => api);
vi.mock('../../batches/api', () => batches);

import { E19Route } from './E19Route';
import { e19Text } from './text';

const text = e19Text('en');
const BATCH = '0192f1c0-7a3b-7000-8000-000000000001';

const today = {
  date: '2026-12-04',
  brew_days: [
    {
      batch_id: BATCH,
      recipe_name: 'Weizen',
      planned_at: '2026-12-04T08:30:00Z',
      next_step: 'Mash in',
    },
  ],
  active_batches: [
    { batch_id: BATCH, stage: 'fermenting', next_step_due_at: '2026-12-04T10:00:00Z' },
  ],
  due_tasks: [{ batch_id: BATCH, step_id: 's-1', kind: 'dry_hop', due_at: '2026-12-04T10:00:00Z' }],
  notifications: [],
  unread_notification_count: 0,
};

const empty = { ...today, brew_days: [], active_batches: [], due_tasks: [] };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E19Route', () => {
  it('maps the Today aggregate to brew days, active batches and due steps', async () => {
    api.getOperatorToday.mockResolvedValue(today);
    batches.listBatches.mockResolvedValue({
      items: [{ id: BATCH, code: 'B-13', name: 'Weizen #13' }],
      next_cursor: null,
    });
    const open = vi.fn();
    render(<E19Route workspaceId="w" locale="en" onOpenBatches={open} />);

    expect(await screen.findByRole('heading', { name: text.brewDaysHeading })).toBeInTheDocument();
    expect(screen.getByText('Next: Mash in')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: text.activeBatchesHeading })).toBeInTheDocument();
    expect(screen.getAllByText('Weizen #13').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: text.dueStepsHeading })).toBeInTheDocument();
    expect(screen.getByText('Dry hop', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('B-13 · Weizen #13')).toBeInTheDocument();
    expect(api.getOperatorToday).toHaveBeenCalledWith('w', undefined, expect.anything());

    fireEvent.click(screen.getByRole('button', { name: text.openStepLabel }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('shows the checklist tasks with a link, also on a day with nothing else', async () => {
    const task = {
      id: 'ct1',
      template_id: 'tp1',
      template_name: 'Keg washing check',
      trigger_id: 'tr1',
      subject: 'Van 2',
      due_at: '2026-12-03T08:00:00Z',
      status: 'open',
      overdue: true,
      version: 1,
    };
    api.getOperatorToday.mockResolvedValue({ ...empty, checklist_tasks: [task] });
    batches.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<E19Route workspaceId="w" locale="en" />);
    expect(await screen.findByText('Keg washing check · Van 2')).toBeInTheDocument();
    expect(screen.getByText(text.checklistLate)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: text.openChecklistsLabel })).toHaveAttribute(
      'href',
      '#/checklists/tasks',
    );
    expect(screen.queryByText(text.emptyTitle)).toBeNull();
  });

  it('keeps working when the batch list fails', async () => {
    api.getOperatorToday.mockResolvedValue(today);
    batches.listBatches.mockRejectedValue(new ApiError(500, null));
    render(<E19Route workspaceId="w" locale="en" />);
    expect(await screen.findByText(`${BATCH.slice(0, 8)} · Weizen`)).toBeInTheDocument();
  });

  it('shows loading first', () => {
    api.getOperatorToday.mockReturnValue(new Promise(() => undefined));
    batches.listBatches.mockReturnValue(new Promise(() => undefined));
    render(<E19Route workspaceId="w" locale="en" />);
    expect(screen.getByText(text.loadingTitle)).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    api.getOperatorToday.mockResolvedValue(empty);
    batches.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<E19Route workspaceId="w" locale="en" />);
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    api.getOperatorToday.mockRejectedValueOnce(new ApiError(500, null));
    api.getOperatorToday.mockResolvedValue(empty);
    batches.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<E19Route workspaceId="w" locale="en" />);
    fireEvent.click(await screen.findByRole('button', { name: text.retryLabel }));
    await waitFor(() => expect(api.getOperatorToday).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows the permission state for 403', async () => {
    api.getOperatorToday.mockRejectedValue(new ApiError(403, null));
    batches.listBatches.mockResolvedValue({ items: [], next_cursor: null });
    render(<E19Route workspaceId="w" locale="en" />);
    expect(await screen.findByText(text.permissionTitle)).toBeInTheDocument();
  });

  it('hides the rows of the old workspace while the new workspace loads', async () => {
    api.getOperatorToday.mockResolvedValueOnce(today);
    batches.listBatches.mockResolvedValueOnce({
      items: [{ id: BATCH, code: 'B-13', name: 'Weizen #13' }],
      next_cursor: null,
    });
    const view = render(<E19Route workspaceId="a" locale="en" />);
    expect(await screen.findByText('B-13 · Weizen #13')).toBeInTheDocument();

    api.getOperatorToday.mockReturnValue(new Promise(() => undefined));
    batches.listBatches.mockReturnValue(new Promise(() => undefined));
    view.rerender(<E19Route workspaceId="b" locale="en" />);

    expect(screen.getByText(text.loadingTitle)).toBeInTheDocument();
    expect(screen.queryByText('B-13 · Weizen #13')).not.toBeInTheDocument();
    expect(screen.queryByText('Next: Mash in')).not.toBeInTheDocument();
    expect(api.getOperatorToday).toHaveBeenLastCalledWith('b', undefined, expect.anything());
  });

  it('has Turkish text', () => {
    expect(e19Text('tr').title).toBe('Bugün');
  });
});
