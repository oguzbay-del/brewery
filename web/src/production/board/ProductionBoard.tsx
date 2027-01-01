import { useEffect, useState } from 'react';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { batchStepName } from '../../batches/stepNames';
import { useLocale } from '../../i18n/locale';
import { StateView } from '../../kit';
import { AddTankForm } from './AddTankForm';
import './productionBoard.css';
import { Heading, List, ListItem, TextLink } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

type Board = components['schemas']['ProductionBoard'];
type BoardBatch = components['schemas']['BoardBatch'];
type BoardState = { kind: 'loading' | 'error' | 'denied' } | { kind: 'ready'; board: Board };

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
  /** The hint of a batch with an old reading. `time` is the time of the last reading. */
  dataStale: (time: string) => string;
  /** The last specific gravity of a batch. */
  gravity: (sg: number) => string;
  /** The last temperature of a batch in °C. */
  temperature: (celsius: number) => string;
  /** The day of a batch in its stage. */
  day: (day: number) => string;
  /** When the next step is due. */
  due: (time: string) => string;
  /** A tank without a batch. */
  emptyTank: string;
  batchStages: Record<string, string>;
  cleaningStatuses: Record<string, string>;
}

export interface ProductionBoardProps {
  workspaceId: string;
  allowed: boolean;
  labels: ProductionBoardLabels;
  /** The link of one vessel. Without it, the names are plain text. */
  vesselHref?: (vesselId: string) => string;
  /** Shows the form that adds a tank (permission `settings.equipment`, module writable). */
  canAddTank?: boolean;
}

/** A clock time, with the date when it is not today: else an old time looks like a time of today. */
function useShortTime(): (value: string) => string {
  const locale = useLocale();
  return (value) => {
    const moment = new Date(value);
    if (Number.isNaN(moment.getTime())) return value;
    const today = moment.toDateString() === new Date().toDateString();
    return new Intl.DateTimeFormat(locale, {
      ...(today ? {} : { dateStyle: 'medium' as const }),
      timeStyle: 'short',
    }).format(moment);
  };
}

/** The "data is old" hint. The server decides when a reading is old. */
function StaleReading({ at, labels }: { at: string; labels: ProductionBoardLabels }) {
  const time = useShortTime();
  return (
    <span className="production-board__stale">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5V8l2.5 1.5" />
      </svg>
      {labels.dataStale(time(at))}
    </span>
  );
}

/** The last gravity and temperature. A missing value has no text. */
function Readings({ batch, labels }: { batch: BoardBatch; labels: ProductionBoardLabels }) {
  const gravity = batch.last_gravity_sg ?? null;
  const temperature = batch.last_temperature_c ?? null;
  if (gravity === null && temperature === null) return null;
  return (
    <span className="production-board__readings">
      {gravity !== null && <span>{labels.gravity(gravity)}</span>}
      {temperature !== null && <span>{labels.temperature(temperature)}</span>}
    </span>
  );
}

/** The plan gives a batch on hold its own column: it goes first, out of its stage column. */
function withHoldColumn(columns: Board['columns']): Board['columns'] {
  const held = columns.flatMap((column) => column.batches.filter((batch) => batch.on_hold));
  if (held.length === 0) return columns;
  return [
    { stage: 'on_hold', batches: held },
    ...columns
      .map((column) => ({ ...column, batches: column.batches.filter((batch) => !batch.on_hold) }))
      .filter((column) => column.batches.length > 0),
  ];
}

function BoardContent({
  workspaceId,
  labels,
  vesselHref,
  canAddTank,
}: Omit<ProductionBoardProps, 'allowed'>) {
  const [state, setState] = useState<BoardState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const time = useShortTime();

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<Board>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/production/board`, {
      signal: controller.signal,
    }).then(
      (board) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', board });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && (error.status === 401 || error.status === 403);
        setState({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  function retry() {
    setState({ kind: 'loading' });
    setAttempt((previous) => previous + 1);
  }

  const vesselName = (vessel: { id: string; name?: string | null }) =>
    vesselHref ? (
      <TextLink className="production-board__vessel" href={vesselHref(vessel.id)}>
        {vessel.name}
      </TextLink>
    ) : (
      vessel.name
    );

  return (
    <section className="production-board">
      <Heading level={1}>{labels.title}</Heading>
      {state.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {state.kind === 'denied' && <StateView kind="error" title={labels.denied} />}
      {state.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <Button variant="secondary" type="submit" onClick={retry}>
              {labels.retry}
            </Button>
          }
        />
      )}
      {state.kind === 'ready' && (
        <div className="production-board__columns">
          <section>
            <Heading level={2}>{labels.batches}</Heading>
            {state.board.columns.every((column) => column.batches.length === 0) && (
              <StateView kind="empty" title={labels.emptyBatches} />
            )}
            {withHoldColumn(state.board.columns).map((column) => (
              <section key={column.stage}>
                <Heading level={3}>
                  {labels.batchStages[column.stage] ?? labels.unknownStatus}
                </Heading>
                <List className="production-board__list">
                  {column.batches.map((batch) => (
                    <ListItem key={JSON.stringify([batch.batch_id, batch.vessel?.id])}>
                      {batch.vessel && (
                        <span className="production-board__tank-name">
                          {vesselName(batch.vessel)}
                        </span>
                      )}
                      <strong>{batch.recipe_name}</strong>
                      <span className="production-board__meta">{labels.day(batch.day)}</span>
                      <Readings batch={batch} labels={labels} />
                      {batch.next_step && <span>{batchStepName({ name: batch.next_step })}</span>}
                      {batch.due_at && (
                        <span className="production-board__meta">
                          {labels.due(time(batch.due_at))}
                        </span>
                      )}
                      {batch.reading_stale && batch.last_reading_at && (
                        <StaleReading at={batch.last_reading_at} labels={labels} />
                      )}
                    </ListItem>
                  ))}
                </List>
              </section>
            ))}
          </section>
          <section>
            <Heading level={2}>{labels.vessels}</Heading>
            {canAddTank && (
              <AddTankForm
                workspaceId={workspaceId}
                // The board stays in place while it is read again.
                onCreated={() => setAttempt((previous) => previous + 1)}
              />
            )}
            {state.board.unassigned_vessels.length === 0 && (
              <StateView kind="empty" title={labels.emptyVessels} />
            )}
            <List className="production-board__list">
              {state.board.unassigned_vessels.map((vessel) => (
                <ListItem key={vessel.id}>
                  <strong>{vesselName(vessel)}</strong>
                  <span className="production-board__meta">{labels.emptyTank}</span>
                </ListItem>
              ))}
            </List>
          </section>
        </div>
      )}
    </section>
  );
}

export default function ProductionBoard({
  workspaceId,
  allowed,
  labels,
  vesselHref,
  canAddTank,
}: ProductionBoardProps) {
  if (!allowed) return <StateView kind="error" title={labels.denied} />;
  return (
    <BoardContent
      key={workspaceId}
      workspaceId={workspaceId}
      labels={labels}
      vesselHref={vesselHref}
      canAddTank={canAddTank}
    />
  );
}
