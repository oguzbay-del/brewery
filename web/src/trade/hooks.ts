import { useCallback, useEffect, useRef, useState } from 'react';
import { newUuid } from '../api/client';
import { StaleVersionError } from '../api/errors';
import type { Page } from './api';
import { isSettled, isUnknownResult } from './support';

export type Load<T> =
  { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: T };

/**
 * Loads one value. `load` must keep its identity (`useCallback`): a new function starts a new
 * load. `reload` keeps the shown value until the new one comes.
 */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
): Load<T> & { reload: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ load: unknown; result: Load<T> } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const settle = (result: Load<T>) => {
      if (!controller.signal.aborted) setState({ load, result });
    };
    load(controller.signal).then(
      (data) => settle({ status: 'ready', data }),
      (error: unknown) => settle({ status: 'error', error }),
    );
    return () => controller.abort();
  }, [load, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const result: Load<T> = state && state.load === load ? state.result : { status: 'loading' };
  return { ...result, reload };
}

export type Pages<T> = Load<T[]> & {
  reload: () => void;
  /** Reads the next page; `null` on the last page. */
  more: (() => void) | null;
  moreBusy: boolean;
  moreFailed: boolean;
};

/** Loads a list by pages. `load` must keep its identity, as in `useLoad`. */
export function usePages<T>(
  load: (cursor: string | undefined, signal?: AbortSignal) => Promise<Page<T>>,
): Pages<T> {
  const first = useLoad(useCallback((signal: AbortSignal) => load(undefined, signal), [load]));
  const page = first.status === 'ready' ? first.data : null;
  const [extra, setExtra] = useState<{
    page: Page<T>;
    items: T[];
    next: string | null;
    failed: boolean;
    busy: boolean;
  } | null>(null);
  const added = page && extra?.page === page ? extra : null;
  const next = added ? added.next : (page?.next_cursor ?? null);

  const more = () => {
    if (!page || !next || added?.busy) return;
    const items = added?.items ?? [];
    setExtra({ page, items, next, failed: false, busy: true });
    // An answer for an older first page finds another page in the state and changes nothing.
    load(next).then(
      (answer) =>
        setExtra((now) =>
          now?.page === page
            ? {
                page,
                items: [...items, ...answer.items],
                next: answer.next_cursor ?? null,
                failed: false,
                busy: false,
              }
            : now,
        ),
      () =>
        setExtra((now) =>
          now?.page === page ? { page, items, next, failed: true, busy: false } : now,
        ),
    );
  };

  const paging = {
    reload: first.reload,
    more: next ? more : null,
    moreBusy: added?.busy ?? false,
    moreFailed: added?.failed ?? false,
  };
  if (first.status !== 'ready') return { ...first, ...paging };
  return { status: 'ready', data: [...first.data.items, ...(added?.items ?? [])], ...paging };
}

export interface Submit {
  busy: boolean;
  error: unknown;
  /**
   * True from a write without an answer until a retry gets one. A form that books something then
   * keeps its values (`FormFrame once`), so the retry has the same content and the same key.
   */
  unknown: boolean;
  /** The same content keeps its key, so a retry does not write a second record. */
  keyFor: (content: unknown) => string;
  /** Runs one write. Gives the answer, or `undefined` after a failure (then `error` is set). */
  run: <T>(write: () => Promise<T>) => Promise<{ value: T } | undefined>;
  /**
   * `run` for a record with a version: `onStale` when another user changed it before (412), with
   * the current record of the answer.
   */
  save: <T>(
    write: () => Promise<T>,
    onSaved: (value: T) => void,
    onStale: (current: unknown) => void,
  ) => Promise<void>;
}

export function useSubmit(): Submit {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [unknown, setUnknown] = useState(false);
  const running = useRef(false);
  const intent = useRef({ content: '', key: '' });

  const keyFor = (body: unknown): string => {
    const content = JSON.stringify(body);
    if (intent.current.content !== content) intent.current = { content, key: newUuid() };
    return intent.current.key;
  };
  const run = async <T>(write: () => Promise<T>): Promise<{ value: T } | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const value = await write();
      intent.current = { content: '', key: '' };
      setUnknown(false);
      return { value };
    } catch (caught) {
      setError(caught);
      // A refusal before the operation ran (401, 403, 429) says nothing about the earlier try.
      setUnknown((before) => isUnknownResult(caught) || (before && !isSettled(caught)));
      return undefined;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const save: Submit['save'] = async (write, onSaved, onStale) => {
    const done = await run(async () => {
      try {
        return { saved: await write(), stale: null };
      } catch (caught) {
        if (caught instanceof StaleVersionError) return { stale: caught.current };
        throw caught;
      }
    });
    if (!done) return;
    if (done.value.stale) onStale(done.value.stale);
    else onSaved(done.value.saved);
  };
  return { busy, error, unknown, keyFor, run, save };
}
