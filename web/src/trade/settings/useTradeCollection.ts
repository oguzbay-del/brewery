import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TradePage } from './tradeSettingsApi';

/** The read state of one list screen. */
export type TradeLoadState<T> =
  { status: 'loading' } | { status: 'ready'; items: T[] } | { status: 'error' };

/** Reads one page of a list endpoint. */
export type TradeLoader<T> = (workspaceId: string, signal: AbortSignal) => Promise<TradePage<T>>;

export interface TradeCollection<T> {
  state: TradeLoadState<T>;
  /** Runs the read again. The error view uses it for its retry action. */
  reload: () => void;
}

/**
 * One finished read, kept together with the key of the read that produced it. A settlement of an
 * old key never reaches the state, so a late answer cannot replace a newer read.
 */
interface TradeSettlement<T> {
  key: string;
  ok: boolean;
  items: T[];
}

/**
 * Reads one list for one workspace. It reads again when the workspace changes or when `reload`
 * runs. `enabled` is false when the user has no permission for the list, so the screen sends no
 * request at all and the state stays in the loading shape.
 *
 * The effect only starts the read. The state changes in the answer of the read, and the loading
 * shape comes from the key of the read that is running now. A loader that answers with a value
 * that is not a page counts as a failed read, so one bad answer cannot break the screen.
 */
export function useTradeCollection<T>(
  workspaceId: string,
  load: TradeLoader<T>,
  enabled = true,
): TradeCollection<T> {
  const [attempt, setAttempt] = useState(0);
  const [settlement, setSettlement] = useState<TradeSettlement<T> | null>(null);

  /** The name of one read: the workspace, whether the read is open, and the retry count. */
  const key = `${enabled ? 'open' : 'closed'}:${workspaceId}:${attempt}`;

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    let current = true;
    const finish = (ok: boolean, items: T[]): void => {
      if (current) setSettlement({ key, ok, items });
    };
    try {
      const answer = load(workspaceId, controller.signal);
      Promise.resolve(answer).then(
        (page) =>
          finish(
            page !== null && Array.isArray(page.items),
            Array.isArray(page?.items) ? page.items : [],
          ),
        () => finish(false, []),
      );
    } catch {
      finish(false, []);
    }
    return () => {
      current = false;
      controller.abort();
    };
  }, [enabled, key, load, workspaceId]);

  const state = useMemo<TradeLoadState<T>>(() => {
    if (!enabled) return { status: 'loading' };
    if (settlement === null || settlement.key !== key) return { status: 'loading' };
    return settlement.ok ? { status: 'ready', items: settlement.items } : { status: 'error' };
  }, [enabled, key, settlement]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  return { state, reload };
}
