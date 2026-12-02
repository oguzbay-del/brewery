import { useEffect, useState } from 'react';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { Callout, StateView, StatusBadge } from '../../kit';
import './productionBoard.css';

type Vessel = components['schemas']['Vessel'];
type Batch = components['schemas']['Batch'];
type Page<T> = { items: T[]; next_cursor?: string | null };
type ListState<T> = {
  items: T[];
  next: string | null;
  status: 'loading' | 'ready' | 'error' | 'denied';
};

export interface ProductionBoardLabels {
  title: string;
  limitation: string;
  vessels: string;
  batches: string;
  loading: string;
  error: string;
  denied: string;
  emptyVessels: string;
  emptyBatches: string;
  retry: string;
  more: string;
  cleaningStatus: string;
  unknownStatus: string;
  batchStages: Record<string, string>;
  cleaningStatuses: Record<string, string>;
}

export interface ProductionBoardProps {
  workspaceId: string;
  allowed: boolean;
  labels: ProductionBoardLabels;
}

function usePage<T>(workspaceId: string, resource: 'vessels' | 'batches') {
  const [state, setState] = useState<ListState<T>>({
    items: [],
    next: null,
    status: 'loading',
  });
  const [cursor, setCursor] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = cursor === null ? '' : `?${new URLSearchParams({ cursor }).toString()}`;
    apiFetch<Page<T>>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/${resource}${query}`, {
      signal: controller.signal,
    }).then(
      (page) => {
        if (!controller.signal.aborted) {
          setState((previous) => ({
            items: cursor === null ? page.items : [...previous.items, ...page.items],
            next: page.next_cursor ?? null,
            status: 'ready',
          }));
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          const denied =
            error instanceof ApiError && (error.status === 401 || error.status === 403);
          setState((previous) =>
            denied ? { items: [], next: null, status: 'denied' } : { ...previous, status: 'error' },
          );
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, resource, cursor, attempt]);

  function more() {
    if (state.status !== 'ready' || state.next === null) return;
    setState((previous) => ({ ...previous, status: 'loading' }));
    setCursor(state.next);
  }

  function retry() {
    setState((previous) => ({ ...previous, status: 'loading' }));
    setAttempt((previous) => previous + 1);
  }

  return { state, more, retry };
}

function BoardContent({ workspaceId, labels }: Omit<ProductionBoardProps, 'allowed'>) {
  const vessels = usePage<Vessel>(workspaceId, 'vessels');
  const batches = usePage<Batch>(workspaceId, 'batches');

  function listState<T>(list: ReturnType<typeof usePage<T>>, empty: string) {
    return (
      <>
        {list.state.status === 'loading' && <StateView kind="loading" title={labels.loading} />}
        {list.state.status === 'denied' && <StateView kind="error" title={labels.denied} />}
        {list.state.status === 'error' && (
          <StateView
            kind="error"
            title={labels.error}
            action={<button onClick={list.retry}>{labels.retry}</button>}
          />
        )}
        {list.state.status === 'ready' && list.state.items.length === 0 && (
          <StateView kind="empty" title={empty} />
        )}
        {list.state.status === 'ready' && list.state.next !== null && (
          <button onClick={list.more}>{labels.more}</button>
        )}
      </>
    );
  }

  return (
    <section className="production-board">
      <h1>{labels.title}</h1>
      <Callout tone="info" title={labels.limitation} />
      <div className="production-board__columns">
        <section>
          <h2>{labels.vessels}</h2>
          <ul className="production-board__list">
            {vessels.state.items.map((vessel) => (
              <li key={vessel.id}>
                <strong>{vessel.name || vessel.code || vessel.id}</strong>
                {vessel.name && vessel.code && <span>{vessel.code}</span>}
                {vessel.cleaning_status && (
                  <span>
                    {labels.cleaningStatus}{' '}
                    <StatusBadge
                      tone="neutral"
                      label={
                        labels.cleaningStatuses[vessel.cleaning_status] ?? labels.unknownStatus
                      }
                    />
                  </span>
                )}
              </li>
            ))}
          </ul>
          {listState(vessels, labels.emptyVessels)}
        </section>
        <section>
          <h2>{labels.batches}</h2>
          <ul className="production-board__list">
            {batches.state.items.map((batch) => (
              <li key={batch.id}>
                <strong>{batch.name}</strong>
                <span>{batch.code}</span>
                <StatusBadge
                  tone="neutral"
                  label={labels.batchStages[batch.stage] ?? labels.unknownStatus}
                />
              </li>
            ))}
          </ul>
          {listState(batches, labels.emptyBatches)}
        </section>
      </div>
    </section>
  );
}

export default function ProductionBoard({ workspaceId, allowed, labels }: ProductionBoardProps) {
  if (!allowed) return <StateView kind="error" title={labels.denied} />;
  return <BoardContent key={workspaceId} workspaceId={workspaceId} labels={labels} />;
}
