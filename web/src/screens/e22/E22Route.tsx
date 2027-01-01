import { useEffect, useState } from 'react';
import { withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { FillingForm } from '../../trade/FillingForm';
import { getPackagingRun, listCipRuns, type CipRun, type PackagingRun } from './api';
import { listMembers } from '../web-06/api';
import { E22Screen, type E22CipRecord, type E22PackageRecord } from './E22Screen';
import { PackagingForm } from './PackagingForm';
import { e22Text } from './text';

export interface E22RouteProps {
  workspaceId: string;
  /** The `vessel` query parameter of the link. The CIP form needs it. */
  vesselId?: string;
  /** False without the `container.status` permission or in a read-only module. */
  canWrite: boolean;
  /** True when the user can make the finished-goods lot of a filling (Business mode). */
  canMakeLot?: boolean;
}

type Load = { kind: 'loading' | 'error' | 'permission' } | { kind: 'ready'; run?: CipRun };

function laterRun(current: CipRun | undefined, next: CipRun): CipRun {
  return !current || Date.parse(next.started_at) >= Date.parse(current.started_at) ? next : current;
}

/**
 * The list is in creation order and the contract has no sort and no cursor parameter. While the
 * server has more runs, read on with `from` set to the latest start seen.
 */
async function newestRun(
  workspaceId: string,
  vesselId: string | undefined,
  signal: AbortSignal,
): Promise<CipRun | undefined> {
  let newest: CipRun | undefined;
  let from: string | undefined;
  for (;;) {
    const page = await listCipRuns(workspaceId, { target_id: vesselId, from, signal });
    newest = page.items.reduce(laterRun, newest);
    if (!page.next_cursor || !newest || newest.started_at === from) return newest;
    from = newest.started_at;
  }
}

export function E22Route(props: E22RouteProps) {
  // The key drops the form and the result of the old target.
  return <E22Content key={`${props.workspaceId}:${props.vesselId ?? ''}`} {...props} />;
}

function E22Content({ workspaceId, vesselId, canWrite, canMakeLot = false }: E22RouteProps) {
  const translate = useTranslate();
  const locale = useLocale();
  const text = e22Text(translate);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The API has no list of packaging runs, so the panel shows the run made on this screen.
  const [packed, setPacked] = useState<{
    run: PackagingRun;
    batch: string;
    packageType: string;
  } | null>(null);
  const [filling, setFilling] = useState(false);

  // The names of the operators. A role without the member list sees no name.
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const controller = new AbortController();
    listMembers(workspaceId, controller.signal).then(
      (members) => {
        if (controller.signal.aborted || !members) return;
        setNames(
          Object.fromEntries(
            members.flatMap((m) => (m.display_name ? [[m.user_id, m.display_name]] : [])),
          ),
        );
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId]);

  useEffect(() => {
    const controller = new AbortController();
    newestRun(workspaceId, vesselId, controller.signal).then(
      (run) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', run });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ kind: denied ? 'permission' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, vesselId, attempt]);

  const refreshRun = (runId: string) => {
    // The totals are only information: after a failure the old totals stay.
    getPackagingRun(workspaceId, runId).then(
      (next) => setPacked((now) => (now?.run.id === runId ? { ...now, run: next } : now)),
      () => undefined,
    );
  };

  const run = load.kind === 'ready' ? load.run : undefined;
  const date = (value: string) =>
    new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const number = (value: number | null | undefined) =>
    value === null || value === undefined ? '—' : value.toLocaleString(locale);
  // A run that was recorded step by step shows its steps. Else the run is the only row.
  const steps = run?.steps ?? [];
  const unit = (value: number | null | undefined, code: string) =>
    value === null || value === undefined
      ? '—'
      : withUnit(number(value), translate(`units.${code}.symbol`));
  // The time between the two time stamps of the server, in whole minutes.
  const duration = (from: string, to: string) =>
    unit(Math.round((Date.parse(to) - Date.parse(from)) / 60000), 'min');
  const stepName = (kind: string) => {
    const key = `ui.cip.step_${kind}`;
    const name = translate(key);
    return name === key ? kind : name;
  };
  const cip: E22CipRecord | null = run
    ? {
        subtitle: date(run.started_at),
        // The contract gives no unit for a concentration, so it shows as a number.
        steps:
          steps.length > 0
            ? steps.map((step, index) => ({
                id: `${run.id}-${index}`,
                name: stepName(step.kind),
                concentration: number(step.concentration),
                temperature: unit(step.temperature, 'c'),
                duration: duration(step.started_at, step.ended_at),
              }))
            : [
                {
                  id: run.id,
                  name: run.program,
                  concentration: number(run.concentration),
                  temperature: unit(run.temperature, 'c'),
                  duration: duration(run.started_at, run.ended_at),
                },
              ],
        facts: [
          ...(steps.length > 0
            ? [{ id: 'program', label: text.cipProgramLabel, value: run.program }]
            : []),
          {
            id: 'result',
            label: text.cipResultLabel,
            value: run.result === 'pass' ? text.cipResultPass : text.cipResultFail,
            tone: run.result === 'pass' ? 'success' : 'error',
          },
          { id: 'started', label: text.cipStartedAtLabel, value: date(run.started_at) },
          { id: 'ended', label: text.cipEndedAtLabel, value: date(run.ended_at) },
          ...(names[run.created_by]
            ? [{ id: 'done_by', label: translate('ui.cip.done_by'), value: names[run.created_by]! }]
            : []),
        ],
      }
    : null;

  const liters = (value: number) => withUnit(number(value), 'L');
  const fact = (id: string, value: string) => ({
    id,
    label: translate(`ui.cip.${id}`),
    value,
  });
  const packaging: E22PackageRecord | null = packed
    ? {
        subtitle: packed.batch,
        lotCode: '',
        lines: [
          {
            id: packed.run.id,
            format: packed.packageType,
            count: number(packed.run.filled_count),
            volume: liters(packed.run.filled_volume),
          },
        ],
        facts: [
          fact('run_planned', liters(packed.run.planned_volume)),
          fact('run_filled_count', number(packed.run.filled_count)),
          fact('run_filled_volume', liters(packed.run.filled_volume)),
          fact('loss', liters(packed.run.loss_volume)),
          fact('run_containers', number(packed.run.container_ids.length)),
          fact('run_created_at', date(packed.run.created_at)),
          fact('run_id', packed.run.id),
        ],
      }
    : null;

  return (
    <E22Screen
      text={steps.length > 0 ? { ...text, stepColumn: translate('ui.cip.step') } : text}
      state={load.kind}
      cip={cip}
      packaging={packaging}
      packagingForm={
        canWrite ? (
          <>
            {packed && (
              <FillingForm
                key={packed.run.id}
                workspaceId={workspaceId}
                run={packed.run}
                canMakeLot={canMakeLot}
                onFilled={() => refreshRun(packed.run.id)}
                onPending={setFilling}
              />
            )}
            {/* A new run replaces the filling form, and an open lot cannot be made later. */}
            <div hidden={filling}>
              <PackagingForm
                workspaceId={workspaceId}
                onCreated={(created, names) => setPacked({ run: created, ...names })}
              />
            </div>
          </>
        ) : undefined
      }
      workspaceId={canWrite ? workspaceId : undefined}
      cipTarget={vesselId ? { kind: 'vessel', id: vesselId } : undefined}
      onCipRunCreated={(created) =>
        setLoad((previous) =>
          previous.kind === 'ready'
            ? { kind: 'ready', run: laterRun(previous.run, created) }
            : previous,
        )
      }
      onRetry={() => {
        setLoad({ kind: 'loading' });
        setAttempt((value) => value + 1);
      }}
    />
  );
}
