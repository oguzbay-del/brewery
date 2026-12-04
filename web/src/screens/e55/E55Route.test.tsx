import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ getProductionToday: vi.fn() }));
vi.mock('./api', () => api);

import { E55Route } from './E55Route';
import { e55Text } from './text';

const text = e55Text('en');
const item = {
  id: 's1',
  batch_code: 'B-1',
  name: 'Mash',
  status: 'running',
  planned_start_at: '2026-11-26T08:00:00Z',
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E55Route', () => {
  it('shows the open steps of the requested date', async () => {
    api.getProductionToday.mockResolvedValue({
      date: '2026-11-26',
      items: [item, { ...item, id: 's2', name: 'Boil', status: 'pending', planned_start_at: null }],
    });
    render(<E55Route workspaceId="w" date="2026-11-26" />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(await screen.findByText('B-1 · Mash')).toBeInTheDocument();
    expect(screen.getByText(text.statusRunning)).toBeInTheDocument();
    expect(screen.getByText(text.statusPending)).toBeInTheDocument();
    expect(screen.getByText(text.noTime)).toBeInTheDocument();
    expect(screen.getByText(text.tanksEmpty)).toBeInTheDocument();
    expect(api.getProductionToday.mock.calls[0]?.slice(0, 2)).toEqual(['w', '2026-11-26']);
  });

  it('uses a local date when none is given', async () => {
    api.getProductionToday.mockResolvedValue({ date: 'x', items: [] });
    render(<E55Route workspaceId="w" />);
    await screen.findByText(text.tasksEmpty);
    expect(api.getProductionToday.mock.calls[0]?.[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('shows an error and retries', async () => {
    api.getProductionToday.mockRejectedValueOnce(new ApiError(500, null));
    render(<E55Route workspaceId="w" />);
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    api.getProductionToday.mockResolvedValue({ date: 'x', items: [item] });
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText('B-1 · Mash')).toBeInTheDocument();
  });

  it('shows a forbidden state on 403', async () => {
    api.getProductionToday.mockRejectedValue(new ApiError(403, null));
    render(<E55Route workspaceId="w" />);
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });
});
