import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/errors';
import { listBatches, type Batch } from '../../batches/api';
import { batchStepName } from '../../batches/stepNames';
import { resolveLocale } from '../../i18n/catalog';
import { formatDateTime } from '../../i18n/dates';
import { CHECKLIST_TASKS_HASH } from '../../shell/screenLinks';
import {
  E19Screen,
  type E19ActiveBatch,
  type E19BrewDay,
  type E19ChecklistTask,
  type E19Step,
} from './E19Screen';
import { getOperatorToday, type OperatorToday } from './api';
import { e19Text, type E19RouteText } from './text';

export interface E19RouteProps {
  workspaceId: string;
  locale?: 'tr' | 'en';
  /** Opens the batch list from a due step. A batch has no route of its own yet. */
  onOpenBatches?: () => void;
}

type BatchNames = ReadonlyMap<string, Pick<Batch, 'code' | 'name'>>;

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; today: OperatorToday; batches: BatchNames }
  | { kind: 'failed'; status: number | null };

interface Formatters {
  date: (value: string) => string;
  time: (value: string) => string;
  /** Day and time: a late task can be from an earlier day. */
  dateTime: (value: string) => string;
  stepName: (name: string) => string;
}

function formatters(locale: 'tr' | 'en'): Formatters {
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  return {
    // The server sends the production day as YYYY-MM-DD. Noon UTC keeps the same day.
    date: (value) => {
      const parsed = new Date(`${value}T12:00:00Z`);
      return Number.isNaN(parsed.getTime()) ? value : day.format(parsed);
    },
    time: (value) => {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? value : clock.format(parsed);
    },
    dateTime: (value) => formatDateTime(value, locale),
    stepName: (name) => batchStepName({ name }, locale),
  };
}

function label(map: Record<string, string>, key: string): string {
  return map[key] ?? key;
}

/** Maps the server Today aggregate to the rows of E19. The client calculates nothing. */
export function mapToday(
  today: OperatorToday,
  batches: BatchNames,
  text: E19RouteText,
  format: Formatters,
): {
  brewDays: E19BrewDay[];
  activeBatches: E19ActiveBatch[];
  dueSteps: E19Step[];
  checklistTasks: E19ChecklistTask[];
} {
  const recipeNames = new Map(today.brew_days.map((day) => [day.batch_id, day.recipe_name]));
  const stages = new Map(today.active_batches.map((batch) => [batch.batch_id, batch.stage]));
  const identity = (batchId: string) => {
    const known = batches.get(batchId);
    return {
      code: known?.code ?? batchId.slice(0, 8),
      name: known?.name ?? recipeNames.get(batchId) ?? text.unknownBatch,
    };
  };

  const brewDays = today.brew_days.map((day) => ({
    id: day.batch_id,
    dateLabel: `${format.time(day.planned_at)} · ${day.recipe_name}`,
    summaryLabel: day.next_step
      ? `${text.nextStepPrefix} ${format.stepName(day.next_step)}`
      : text.noNextStep,
  }));

  const activeBatches = today.active_batches.map((batch) => {
    const { code, name } = identity(batch.batch_id);
    const stage = label(text.stages, batch.stage);
    return {
      id: batch.batch_id,
      code,
      name,
      stageLabel: batch.next_step_due_at
        ? `${stage} · ${text.nextDuePrefix} ${format.time(batch.next_step_due_at)}`
        : stage,
    };
  });

  const dueSteps = today.due_tasks.map((task) => {
    const { code, name } = identity(task.batch_id);
    const stage = stages.get(task.batch_id);
    const kind = label(text.stepKinds, task.kind);
    return {
      id: task.step_id,
      batchCode: code,
      batchName: name,
      stageLabel: stage ? label(text.stages, stage) : '',
      kindLabel: kind,
      name: kind,
      status: 'pending' as const,
      statusLabel: text.dueStatus,
      timeLabel: format.time(task.due_at),
    };
  });

  // The server leaves the field out for a user without `checklists.view`.
  const checklistTasks = (today.checklist_tasks ?? []).map((task) => ({
    id: task.id,
    name: [task.template_name, task.subject].filter((part) => part).join(' · '),
    dueLabel: format.dateTime(task.due_at),
    overdue: task.overdue,
    statusLabel: task.overdue
      ? text.checklistLate
      : task.run_id
        ? text.checklistStarted
        : text.dueStatus,
  }));

  return { brewDays, activeBatches, dueSteps, checklistTasks };
}

async function loadBatchNames(workspaceId: string, signal: AbortSignal): Promise<BatchNames> {
  // The names are optional. Without them the screen shows the short batch id.
  try {
    const page = await listBatches(workspaceId, {}, signal);
    return new Map(page.items.map((batch) => [batch.id, { code: batch.code, name: batch.name }]));
  } catch {
    return new Map();
  }
}

/**
 * E19 / pane-td: the operator Today screen on the web (API: today_get).
 * The key resets all workspace-bound state when the workspace changes, so rows of the
 * previous workspace never show while the new request is pending.
 */
export function E19Route(props: E19RouteProps) {
  return <E19RouteBody key={props.workspaceId} {...props} />;
}

function E19RouteBody({ workspaceId, locale = resolveLocale(), onOpenBatches }: E19RouteProps) {
  const text = e19Text(locale);
  const format = useMemo(() => formatters(locale), [locale]);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getOperatorToday(workspaceId, undefined, controller.signal),
      loadBatchNames(workspaceId, controller.signal),
    ])
      .then(([today, batches]) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', today, batches });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const rows = useMemo(
    () =>
      load.kind === 'ready'
        ? mapToday(load.today, load.batches, text, format)
        : { brewDays: [], activeBatches: [], dueSteps: [], checklistTasks: [] },
    [load, text, format],
  );

  const state =
    load.kind === 'loading'
      ? 'loading'
      : load.kind === 'ready'
        ? 'ready'
        : load.status === 403
          ? 'permission'
          : 'error';

  return (
    <E19Screen
      state={state}
      text={text}
      dateValue={load.kind === 'ready' ? format.date(load.today.date) : ''}
      brewDays={rows.brewDays}
      activeBatches={rows.activeBatches}
      dueSteps={rows.dueSteps}
      checklistTasks={rows.checklistTasks}
      checklistsHref={CHECKLIST_TASKS_HASH}
      onOpenStep={onOpenBatches ? () => onOpenBatches() : undefined}
      onRetry={retry}
    />
  );
}
