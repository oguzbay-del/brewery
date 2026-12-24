import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { formatDateTime } from '../../i18n/dates';
import { useLocale } from '../../i18n/locale';
import { Callout, StateView } from '../../kit';
import { listRecallContainers, type RecallContainerPage } from './api';
import './traceability.css';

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
  return Number.isFinite(value) ? String(value) : unknown;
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
        <h2 id="lot-traceability-title">{labels.title}</h2>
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
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              {labels.retry}
            </button>
          }
        />
      )}
      {current?.status === 'ready' && current.page.items.length === 0 && (
        <StateView kind="empty" title={labels.empty} />
      )}
      {current?.status === 'ready' && current.page.items.length > 0 && (
        <div className="lot-traceability__scroll" data-scroll-region tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{labels.serial}</th>
                <th scope="col">{labels.packageType}</th>
                <th scope="col">{labels.status}</th>
                <th scope="col">{labels.volume}</th>
                <th scope="col">{labels.filledAt}</th>
                <th scope="col">{labels.note}</th>
              </tr>
            </thead>
            <tbody>
              {current.page.items.map((container) => (
                <tr key={container.id}>
                  <td>{container.serial_number}</td>
                  <td>{container.package_type_name}</td>
                  <td>{labels.statuses?.[container.status] ?? container.status}</td>
                  <td>
                    {numberValue(container.volume_l, labels.unknown)} {labels.volumeUnit}
                  </td>
                  <td>
                    {container.filled_at ? (
                      <time dateTime={container.filled_at}>
                        {formatDateTime(container.filled_at, locale)}
                      </time>
                    ) : (
                      labels.unknown
                    )}
                  </td>
                  <td>{container.out_note ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {current?.status === 'ready' && (
        <div className="lot-traceability__pagination">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={() => {
              setPagination({
                resource,
                cursor: history[history.length - 1] ?? null,
                history: history.slice(0, -1),
              });
            }}
          >
            {labels.previous}
          </button>
          <button
            type="button"
            disabled={!nextCursor}
            onClick={() => {
              if (nextCursor) {
                setPagination({ resource, cursor: nextCursor, history: [...history, cursor] });
              }
            }}
          >
            {labels.next}
          </button>
        </div>
      )}
    </section>
  );
}
