import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LotTraceability, { type LotTraceabilityLabels } from './LotTraceability';

const api = vi.hoisted(() => ({ listRecallContainers: vi.fn() }));
vi.mock('./api', () => api);

const labels: LotTraceabilityLabels = {
  title: 'Lot traceability',
  lot: 'Lot',
  loading: 'Loading',
  empty: 'No containers',
  error: 'Load failed',
  denied: 'Access denied',
  retry: 'Retry',
  previous: 'Previous',
  next: 'Next',
  serial: 'Serial',
  packageType: 'Package',
  status: 'Status',
  volume: 'Volume',
  filledAt: 'Filled',
  note: 'Note',
  unknown: 'Unknown',
  volumeUnit: 'L',
};

beforeEach(() => api.listRecallContainers.mockReset());
afterEach(cleanup);

describe('LotTraceability', () => {
  it('renders the server recall page and preserves the lot identity', async () => {
    api.listRecallContainers.mockResolvedValue({
      items: [
        {
          id: 'container-1',
          serial_number: 'KEG-0001',
          package_type_name: 'Keg 20 L',
          status: 'filled',
          volume_l: 20,
          filled_at: '2026-11-28T09:00:00Z',
          last_fill_line_id: 'line-1',
          out_note: null,
        },
      ],
      next_cursor: null,
    });

    render(
      <LotTraceability
        workspaceId="workspace"
        lotId="lot"
        lotName="L-2411 · Citra"
        canRead
        labels={labels}
      />,
    );

    expect(await screen.findByText('KEG-0001')).toBeInTheDocument();
    expect(screen.getByText('Lot: L-2411 · Citra')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: labels.filledAt })).toBeInTheDocument();
  });

  it.each([
    ['filled', 'Dolu'],
    ['new_code', 'new_code'],
  ])('names the container status %s and formats the fill time', async (status, shown) => {
    api.listRecallContainers.mockResolvedValue({
      items: [
        {
          id: 'container-1',
          serial_number: 'KEG-0001',
          package_type_name: 'Keg 20 L',
          status,
          volume_l: 20,
          filled_at: '2026-11-28T09:00:00Z',
          out_note: null,
        },
      ],
      next_cursor: null,
    });
    render(
      <LotTraceability
        workspaceId="workspace"
        lotId="lot"
        lotName="L-2411"
        canRead
        labels={{ ...labels, statuses: { filled: 'Dolu' } }}
      />,
    );
    expect(await screen.findByRole('cell', { name: shown })).toBeInTheDocument();
    expect(screen.queryByText('2026-11-28T09:00:00Z')).not.toBeInTheDocument();
  });

  it('uses the server cursor for the next page', async () => {
    api.listRecallContainers
      .mockResolvedValueOnce({ items: [], next_cursor: 'next-cursor' })
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(
      <LotTraceability
        workspaceId="workspace"
        lotId="lot"
        lotName="L-2411"
        canRead
        labels={labels}
      />,
    );

    const next = await screen.findByRole('button', { name: labels.next });
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
    expect(api.listRecallContainers).toHaveBeenLastCalledWith(
      'workspace',
      'lot',
      'next-cursor',
      expect.any(AbortSignal),
    );
  });

  it('resets pagination when the lot changes and rejects cursor cycles', async () => {
    api.listRecallContainers
      .mockResolvedValueOnce({ items: [], next_cursor: 'page-2' })
      .mockResolvedValueOnce({ items: [], next_cursor: 'page-2' })
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    const { rerender } = render(
      <LotTraceability
        workspaceId="workspace"
        lotId="lot-1"
        lotName="Lot 1"
        canRead
        labels={labels}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: labels.next }));
    expect(await screen.findByRole('button', { name: labels.previous })).toBeEnabled();
    expect(screen.getByRole('button', { name: labels.next })).toBeDisabled();

    rerender(
      <LotTraceability
        workspaceId="workspace"
        lotId="lot-2"
        lotName="Lot 2"
        canRead
        labels={labels}
      />,
    );

    expect(await screen.findByRole('button', { name: labels.previous })).toBeDisabled();
    expect(api.listRecallContainers).toHaveBeenLastCalledWith(
      'workspace',
      'lot-2',
      null,
      expect.any(AbortSignal),
    );
  });
});
