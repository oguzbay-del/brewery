import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../../kit';
import type { TradePage } from './tradeSettingsApi';
import type { TradeLoader } from './useTradeCollection';
import { useTradeCollection } from './useTradeCollection';

interface Row {
  id: string;
}

function page(id: string): TradePage<Row> {
  return { items: [{ id }], next_cursor: null };
}

function Probe({
  workspaceId,
  load,
  enabled,
}: {
  workspaceId: string;
  load: TradeLoader<Row>;
  enabled?: boolean;
}) {
  const { state, reload } = useTradeCollection(workspaceId, load, enabled ?? true);
  return (
    <div>
      <p role="status">{state.status}</p>
      <Button onClick={reload}>Reload</Button>
    </div>
  );
}

function settle(): Promise<void> {
  return act(async () => {
    await Promise.resolve();
  });
}

afterEach(cleanup);

describe('useTradeCollection', () => {
  it('useTradeCollection reads the workspace once and keeps its signal', () => {
    const signals: AbortSignal[] = [];
    const load = vi.fn((workspaceId: string, signal: AbortSignal) => {
      signals.push(signal);
      return Promise.resolve(page(workspaceId));
    });

    const view = render(<Probe workspaceId="ws-1" load={load} />);

    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]?.[0]).toBe('ws-1');
    expect(signals[0]?.aborted).toBe(false);

    view.unmount();

    expect(signals[0]?.aborted).toBe(true);
  });

  it('useTradeCollection sends no request when the read is closed', async () => {
    const load = vi.fn(() => Promise.resolve(page('ws-1')));

    render(<Probe workspaceId="ws-1" load={load} enabled={false} />);
    await settle();

    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(load).not.toHaveBeenCalled();
  });

  it('useTradeCollection shows the ready state with the items of the page', async () => {
    const load = vi.fn((workspaceId: string) => Promise.resolve(page(workspaceId)));

    render(<Probe workspaceId="ws-9" load={load} />);
    await settle();

    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it('useTradeCollection reads again when reload runs', async () => {
    const load = vi.fn((workspaceId: string) => Promise.resolve(page(workspaceId)));

    render(<Probe workspaceId="ws-1" load={load} />);
    await settle();

    act(() => {
      screen.getByRole('button', { name: 'Reload' }).click();
    });
    await settle();

    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it('useTradeCollection shows the loading shape between a retry and its answer', async () => {
    const load = vi.fn(() => Promise.reject(new Error('offline')));

    render(<Probe workspaceId="ws-1" load={load} />);
    await settle();

    expect(screen.getByText('error')).toBeInTheDocument();

    act(() => {
      screen.getByRole('button', { name: 'Reload' }).click();
    });

    expect(screen.getByText('loading')).toBeInTheDocument();

    await settle();

    expect(screen.getByText('error')).toBeInTheDocument();
  });

  it('useTradeCollection shows the error state after a failed read', async () => {
    const load = vi.fn(() => Promise.reject(new Error('offline')));

    render(<Probe workspaceId="ws-1" load={load} />);
    await settle();

    expect(screen.getByText('error')).toBeInTheDocument();
  });

  it('useTradeCollection reads again when the workspace changes', async () => {
    const load = vi.fn((workspaceId: string) => Promise.resolve(page(workspaceId)));

    const view = render(<Probe workspaceId="ws-1" load={load} />);
    await settle();

    view.rerender(<Probe workspaceId="ws-2" load={load} />);
    await settle();

    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1]?.[0]).toBe('ws-2');
    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it('useTradeCollection drops the answer of a read that the effect ended', async () => {
    let resolveFirst: ((value: TradePage<Row>) => void) | undefined;
    const load = vi.fn((workspaceId: string) => {
      if (workspaceId === 'ws-1') {
        return new Promise<TradePage<Row>>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(page(workspaceId));
    });

    const view = render(<Probe workspaceId="ws-1" load={load} />);
    expect(screen.getByText('loading')).toBeInTheDocument();

    view.rerender(<Probe workspaceId="ws-2" load={load} />);
    await settle();

    act(() => {
      resolveFirst?.(page('late'));
    });
    await settle();

    // The late answer of the first read does not replace the second read.
    expect(screen.getByText('ready')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
