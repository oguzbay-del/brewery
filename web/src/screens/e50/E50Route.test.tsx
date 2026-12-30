import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ findStockLots: vi.fn(), getLotTrace: vi.fn() }));
vi.mock('./api', () => api);

import { E50Route } from './E50Route';
import { e50Text } from './text';

const text = e50Text('en');
const lot = { id: 'l1', lot_code: 'LOT-1', ingredient_name: 'Cascade' };
const container = {
  id: 'c1',
  serial_number: 'K-001',
  package_type_name: 'Keg 30 L',
  volume_l: 30,
  status: 'filled',
  filled_at: '2026-11-26',
};

function trace(containers: unknown[] = [container]) {
  return {
    lot,
    movements: [],
    batches: [],
    containers: { items: containers },
    generated_at: '2026-11-26T10:00:00Z',
  };
}

function search(code: string): void {
  const input = screen.getByLabelText(text.search);
  fireEvent.change(input, { target: { value: code } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E50Route', () => {
  it('asks for a lot code first', () => {
    render(<E50Route workspaceId="w" />);
    expect(screen.getByText(text.promptTitle)).toBeInTheDocument();
    expect(api.findStockLots).not.toHaveBeenCalled();
  });

  it('shows the containers of the lot that matches the code', async () => {
    api.findStockLots.mockResolvedValue({ items: [{ id: 'x', lot_code: 'LOT-10' }, lot] });
    api.getLotTrace.mockResolvedValue(trace());
    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(await screen.findByText('K-001 · Keg 30 L')).toBeInTheDocument();
    expect(screen.getByText('30 L')).toBeInTheDocument();
    expect(screen.queryByText('2026-11-26')).not.toBeInTheDocument();
    expect(api.getLotTrace).toHaveBeenCalledWith('w', 'l1');
  });

  it('shows a not-found state when no lot has the code', async () => {
    api.findStockLots.mockResolvedValue({ items: [{ id: 'x', lot_code: 'LOT-10' }] });
    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(await screen.findByText(text.notFoundTitle)).toBeInTheDocument();
    expect(api.getLotTrace).not.toHaveBeenCalled();
  });

  it('shows an empty table when no container holds the lot', async () => {
    api.findStockLots.mockResolvedValue({ items: [lot] });
    api.getLotTrace.mockResolvedValue(trace([]));
    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    api.findStockLots.mockRejectedValueOnce(new ApiError(500, null));
    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    api.findStockLots.mockResolvedValue({ items: [lot] });
    api.getLotTrace.mockResolvedValue(trace());
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText('K-001 · Keg 30 L')).toBeInTheDocument();
  });

  it('shows a forbidden state on 403', async () => {
    api.findStockLots.mockRejectedValue(new ApiError(403, null));
    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('resets a shown lot result to idle when Clear is clicked', async () => {
    api.findStockLots.mockResolvedValue({ items: [lot] });
    api.getLotTrace.mockResolvedValue(trace());
    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(await screen.findByText('K-001 · Keg 30 L')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: text.clear }));

    expect(screen.getByLabelText(text.search)).toHaveValue('');
    expect(screen.getByText(text.promptTitle)).toBeInTheDocument();
    expect(screen.queryByText('K-001 · Keg 30 L')).not.toBeInTheDocument();
    expect(screen.queryByText('LOT-1')).not.toBeInTheDocument();
  });

  it('ignores an in-flight lookup that finishes after Clear', async () => {
    let resolveLots!: (value: { items: (typeof lot)[] }) => void;
    api.findStockLots.mockReturnValue(
      new Promise<{ items: (typeof lot)[] }>((resolve) => {
        resolveLots = resolve;
      }),
    );

    render(<E50Route workspaceId="w" />);
    search('LOT-1');
    expect(screen.getByText(text.loading)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: text.clear }));
    expect(screen.getByText(text.promptTitle)).toBeInTheDocument();

    await act(async () => {
      resolveLots({ items: [lot] });
    });

    expect(api.getLotTrace).not.toHaveBeenCalled();
    expect(screen.getByText(text.promptTitle)).toBeInTheDocument();
    expect(screen.queryByText('K-001 · Keg 30 L')).not.toBeInTheDocument();
  });
});
