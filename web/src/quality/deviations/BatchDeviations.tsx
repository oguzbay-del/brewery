import { useEffect, useState } from 'react';
import { formatNumber, withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import { listActualAmounts, type ActualAmount, type ActualAmountPage } from './api';
import './deviations.css';
import {
  HeaderCell,
  Heading,
  PlainTable,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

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
  return typeof value === 'number' && Number.isFinite(value) ? formatNumber(value) : unknown;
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
      <Heading level={2} id="batch-deviations-title">
        {labels.title}
      </Heading>
      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.status === 'denied' && <StateView kind="error" title={labels.denied} />}
      {current?.status === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {labels.retry}
            </Button>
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
              <PlainTable>
                <TableHead>
                  <TableRow>
                    <HeaderCell scope="col">{labels.ingredient}</HeaderCell>
                    <HeaderCell scope="col">{labels.planned}</HeaderCell>
                    <HeaderCell scope="col">{labels.actual}</HeaderCell>
                    <HeaderCell scope="col">{labels.deviation}</HeaderCell>
                    <HeaderCell scope="col">{labels.notes}</HeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {current.page.items.filter(hasDeviation).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.line_name ?? labels.unknown}</TableCell>
                      <TableCell>
                        {withUnit(
                          value(item.planned_amount_kg, labels.unknown),
                          amountUnit(item, labels),
                        )}
                      </TableCell>
                      <TableCell>
                        {withUnit(
                          value(item.actual_amount_kg, labels.unknown),
                          amountUnit(item, labels),
                        )}
                      </TableCell>
                      <TableCell>
                        {withUnit(
                          value(item.deviation_kg, labels.unknown),
                          amountUnit(item, labels),
                        )}{' '}
                        / {withUnit(value(item.deviation_pct, labels.unknown), labels.percentUnit)}
                      </TableCell>
                      <TableCell>{item.notes ?? ''}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </PlainTable>
            </div>
          )}
          <div className="batch-deviations__pagination">
            <Button
              variant="secondary"
              type="button"
              isDisabled={history.length === 0}
              onClick={goPrevious}
            >
              {labels.previous}
            </Button>
            <Button
              variant="secondary"
              type="button"
              isDisabled={!nextCursor}
              onClick={() => {
                if (nextCursor) goNext(nextCursor);
              }}
            >
              {labels.next}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
