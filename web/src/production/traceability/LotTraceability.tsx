import { useEffect, useState } from 'react';
import { formatNumber, withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import { formatDateTime } from '../../i18n/dates';
import { useLocale } from '../../i18n/locale';
import { Callout, StateView } from '../../kit';
import { listRecallContainers, type RecallContainerPage } from './api';
import './traceability.css';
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

export interface LotTraceabilityLabels {
  title: string;
  lot: string;
  loading: string;
  empty: string;
  error: string;
  denied: string;
  retry: string;
  previous: string;
  next: string;
  serial: string;
  packageType: string;
  status: string;
  volume: string;
  filledAt: string;
  note: string;
  unknown: string;
  volumeUnit: string;
  /** Names of the container status codes. An unknown code shows as it is. */
  statuses?: Record<string, string>;
}

export interface LotTraceabilityProps {
  workspaceId: string;
  lotId: string;
  lotName: string;
  canRead: boolean;
  labels: LotTraceabilityLabels;
}

type LoadState =
  | { key: string; status: 'ready'; page: RecallContainerPage }
  | { key: string; status: 'error' | 'denied' };

function numberValue(value: number, unknown: string): string {
  return Number.isFinite(value) ? formatNumber(value) : unknown;
}

export default function LotTraceability({
  workspaceId,
  lotId,
  lotName,
  canRead,
  labels,
}: LotTraceabilityProps) {
  const locale = useLocale();
  const resource = JSON.stringify([workspaceId, lotId]);
  const [pagination, setPagination] = useState<{
    resource: string;
    cursor: string | null;
    history: (string | null)[];
  }>({ resource, cursor: null, history: [] });
  const cursor = pagination.resource === resource ? pagination.cursor : null;
  const history = pagination.resource === resource ? pagination.history : [];
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const key = JSON.stringify([workspaceId, lotId, cursor, attempt]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    listRecallContainers(workspaceId, lotId, cursor, controller.signal).then(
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
  }, [canRead, cursor, key, lotId, workspaceId]);

  if (!canRead) return <Callout tone="warning" title={labels.denied} />;
  const current = state?.key === key ? state : null;
  const candidateNextCursor =
    current?.status === 'ready' ? (current.page.next_cursor ?? null) : null;
  const nextCursor =
    candidateNextCursor && candidateNextCursor !== cursor && !history.includes(candidateNextCursor)
      ? candidateNextCursor
      : null;

  return (
    <section className="lot-traceability" aria-labelledby="lot-traceability-title">
      <header>
        <Heading level={2} id="lot-traceability-title">
          {labels.title}
        </Heading>
        <p>
          {labels.lot}: {lotName}
        </p>
      </header>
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
      {current?.status === 'ready' && current.page.items.length === 0 && (
        <StateView kind="empty" title={labels.empty} />
      )}
      {current?.status === 'ready' && current.page.items.length > 0 && (
        <div className="lot-traceability__scroll" data-scroll-region tabIndex={0}>
          <PlainTable>
            <TableHead>
              <TableRow>
                <HeaderCell scope="col">{labels.serial}</HeaderCell>
                <HeaderCell scope="col">{labels.packageType}</HeaderCell>
                <HeaderCell scope="col">{labels.status}</HeaderCell>
                <HeaderCell scope="col">{labels.volume}</HeaderCell>
                <HeaderCell scope="col">{labels.filledAt}</HeaderCell>
                <HeaderCell scope="col">{labels.note}</HeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {current.page.items.map((container) => (
                <TableRow key={container.id}>
                  <TableCell>{container.serial_number}</TableCell>
                  <TableCell>{container.package_type_name}</TableCell>
                  <TableCell>{labels.statuses?.[container.status] ?? container.status}</TableCell>
                  <TableCell>
                    {withUnit(numberValue(container.volume_l, labels.unknown), labels.volumeUnit)}
                  </TableCell>
                  <TableCell>
                    {container.filled_at ? (
                      <time dateTime={container.filled_at}>
                        {formatDateTime(container.filled_at, locale)}
                      </time>
                    ) : (
                      labels.unknown
                    )}
                  </TableCell>
                  <TableCell>{container.out_note ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </PlainTable>
        </div>
      )}
      {current?.status === 'ready' && (
        <div className="lot-traceability__pagination">
          <Button
            variant="secondary"
            type="button"
            isDisabled={history.length === 0}
            onClick={() => {
              setPagination({
                resource,
                cursor: history[history.length - 1] ?? null,
                history: history.slice(0, -1),
              });
            }}
          >
            {labels.previous}
          </Button>
          <Button
            variant="secondary"
            type="button"
            isDisabled={!nextCursor}
            onClick={() => {
              if (nextCursor) {
                setPagination({ resource, cursor: nextCursor, history: [...history, cursor] });
              }
            }}
          >
            {labels.next}
          </Button>
        </div>
      )}
    </section>
  );
}
