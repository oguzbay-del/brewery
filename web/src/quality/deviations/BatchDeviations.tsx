import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import { listActualAmounts, type ActualAmount, type ActualAmountPage } from './api';
import './deviations.css';

export interface BatchDeviationsLabels {
  title: string;
  loading: string;
  empty: string;
  error: string;
  denied: string;
  retry: string;
  previous: string;
  next: string;
  ingredient: string;
  planned: string;
  actual: string;
  deviation: string;
  notes: string;
  unknown: string;
  amountUnit: string;
  unspecifiedAmountUnit: string;
  percentUnit: string;
}

export interface BatchDeviationsProps {
  workspaceId: string;
  batchId: string;
  canRead: boolean;
  labels: BatchDeviationsLabels;
}

type LoadState =
  | { key: string; status: 'ready'; page: ActualAmountPage }
  | { key: string; status: 'error' | 'denied' };

function value(value: number | null | undefined, unknown: string): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : unknown;
}

function hasDeviation(item: ActualAmount): boolean {
  return (
    item.planned_amount_kg == null ||
    item.line_id == null ||
    item.line_kind == null ||
    item.deviation_kg != null ||
    item.deviation_pct != null
  );
}

function amountUnit(item: ActualAmount, labels: BatchDeviationsLabels): string {
  return item.line_kind === 'misc' ? labels.unspecifiedAmountUnit : labels.amountUnit;
}

export default function BatchDeviations({
  workspaceId,
  batchId,
  canRead,
  labels,
}: BatchDeviationsProps) {
  const resource = JSON.stringify([workspaceId, batchId]);
  const [pagination, setPagination] = useState<{
    resource: string;
    cursor: string | null;
    history: (string | null)[];
  }>({ resource, cursor: null, history: [] });
  const cursor = pagination.resource === resource ? pagination.cursor : null;
  const history = pagination.resource === resource ? pagination.history : [];
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const key = JSON.stringify([workspaceId, batchId, cursor, attempt]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    listActualAmounts(workspaceId, batchId, cursor, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setState({ key, status: 'ready', page });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            key,
            status: error instanceof ApiError && error.status === 403 ? 'denied' : 'error',
          });
        }
      },
    );
    return () => controller.abort();
  }, [batchId, canRead, cursor, key, workspaceId]);

  if (!canRead) return <Callout tone="warning" title={labels.denied} />;
  const current = state?.key === key ? state : null;
  const candidateNextCursor =
    current?.status === 'ready' ? (current.page.next_cursor ?? null) : null;
  const nextCursor =
    candidateNextCursor && candidateNextCursor !== cursor && !history.includes(candidateNextCursor)
      ? candidateNextCursor
      : null;

  function goNext(next: string): void {
    setPagination({ resource, cursor: next, history: [...history, cursor] });
  }

  function goPrevious(): void {
    setPagination({
      resource,
      cursor: history[history.length - 1] ?? null,
      history: history.slice(0, -1),
    });
  }

  return (
    <section className="batch-deviations" aria-labelledby="batch-deviations-title">
      <h2 id="batch-deviations-title">{labels.title}</h2>
      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.status === 'denied' && <StateView kind="error" title={labels.denied} />}
      {current?.status === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              {labels.retry}
            </button>
          }
        />
      )}
      {current?.status === 'ready' && current.page.items.filter(hasDeviation).length === 0 && (
        <StateView kind="empty" title={labels.empty} />
      )}
      {current?.status === 'ready' && (
        <>
          {current.page.items.filter(hasDeviation).length > 0 && (
            <div className="batch-deviations__scroll" data-scroll-region tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{labels.ingredient}</th>
                    <th scope="col">{labels.planned}</th>
                    <th scope="col">{labels.actual}</th>
                    <th scope="col">{labels.deviation}</th>
                    <th scope="col">{labels.notes}</th>
                  </tr>
                </thead>
                <tbody>
                  {current.page.items.filter(hasDeviation).map((item) => (
                    <tr key={item.id}>
                      <td>{item.line_name ?? labels.unknown}</td>
                      <td>
                        {value(item.planned_amount_kg, labels.unknown)} {amountUnit(item, labels)}
                      </td>
                      <td>
                        {value(item.actual_amount_kg, labels.unknown)} {amountUnit(item, labels)}
                      </td>
                      <td>
                        {value(item.deviation_kg, labels.unknown)} {amountUnit(item, labels)} /{' '}
                        {value(item.deviation_pct, labels.unknown)} {labels.percentUnit}
                      </td>
                      <td>{item.notes ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="batch-deviations__pagination">
            <button type="button" disabled={history.length === 0} onClick={goPrevious}>
              {labels.previous}
            </button>
            <button
              type="button"
              disabled={!nextCursor}
              onClick={() => {
                if (nextCursor) goNext(nextCursor);
              }}
            >
              {labels.next}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
