import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listCalendar: vi.fn(),
  createBackwardPlan: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import CalendarScreen from './CalendarScreen';

beforeEach(() => {
  api.listCalendar.mockReset();
  api.createBackwardPlan.mockReset();
});

afterEach(() => cleanup());

describe('CalendarScreen', () => {
  it('shows loading state', () => {
    api.listCalendar.mockReturnValue(new Promise(() => {}));
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading calendar.');
  });

  it('shows empty state', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No calendar entries.')).toBeInTheDocument();
  });

  it('groups entries by planned date', async () => {
    api.listCalendar.mockResolvedValue({
      items: [
        {
          batch_id: 'batch-1',
          code: 'B-0001',
          name: 'House IPA',
          planned_date: '2026-11-28',
          stage: 'planned',
          steps: [],
        },
      ],
    });
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(await screen.findByText('House IPA')).toBeInTheDocument();
    expect(screen.getByText('B-0001')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '2026-11-28' })).toBeInTheDocument();
  });

  it('shows error and retries', async () => {
    api.listCalendar
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.listCalendar).toHaveBeenCalledTimes(2));
  });

  it('reloads when date range changes', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByText('No calendar entries.');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    await waitFor(() =>
      expect(api.listCalendar).toHaveBeenCalledWith(
        'ws-1',
        '2026-12-01',
        expect.any(String),
        expect.any(AbortSignal),
      ),
    );
  });

  it('plans backward dates', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    api.createBackwardPlan.mockResolvedValue({
      brew_date: '2026-10-30',
      conditioning_days: 14,
      fermentation_days: 14,
      ready_date: '2026-11-27',
      stages: [],
    });
    render(<CalendarScreen workspaceId="ws-1" />);
    fireEvent.change(screen.getByLabelText('Recipe version ID'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByText('2026-10-30')).toBeInTheDocument();
    expect(screen.getAllByText('14')).toHaveLength(2);
  });

  it('validates backward plan fields', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    render(<CalendarScreen workspaceId="ws-1" />);
    await screen.findByText('No calendar entries.');
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
  });

  it('shows backward plan API errors', async () => {
    api.listCalendar.mockResolvedValue({ items: [] });
    api.createBackwardPlan.mockRejectedValue(new Error('failed'));
    render(<CalendarScreen workspaceId="ws-1" />);
    fireEvent.change(screen.getByLabelText('Recipe version ID'), { target: { value: 'rv-1' } });
    fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-11-27' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar could not be loaded.');
  });
});
