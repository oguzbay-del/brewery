import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E55Screen, type E55ScreenState, type E55Task } from './E55Screen';
import { getProductionToday, type TodayItem } from './api';
import { e55Locale, e55Text, type E55Text } from './text';

export interface E55RouteProps {
  workspaceId: string;
  /** Production date as `YYYY-MM-DD`. Defaults to the local date. */
  date?: string;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; items: TodayItem[] }
  | { kind: 'failed'; status: number | null };

function localDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function toTask(text: E55Text, item: TodayItem): E55Task {
  const running = item.status === 'running';
  return {
    id: item.id,
    title: `${item.batch_code} · ${item.name}`,
    time: item.planned_start_at
      ? new Intl.DateTimeFormat(e55Locale(), { hour: '2-digit', minute: '2-digit' }).format(
          new Date(item.planned_start_at),
        )
      : text.noTime,
    status: running
      ? { tone: 'info', label: text.statusRunning }
      : { tone: 'neutral', label: text.statusPending },
  };
}

export function E55Route({ workspaceId, date }: E55RouteProps) {
  const text = e55Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getProductionToday(workspaceId, date ?? localDate(), controller.signal)
      .then((today) => setLoad({ kind: 'ready', items: today.items }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [workspaceId, date, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const tasks = useMemo(
    () => (load.kind === 'ready' ? load.items.map((item) => toTask(text, item)) : []),
    [load, text],
  );

  let state: E55ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'failed') {
    state =
      load.status === 403
        ? { kind: 'forbidden', title: text.forbiddenTitle }
        : {
            kind: 'error',
            title: text.errorTitle,
            action: <Button onPress={retry}>{text.retry}</Button>,
          };
  }

  return (
    <E55Screen
      title={text.title}
      description={text.description}
      state={state}
      tasksHeading={text.tasks}
      tasks={tasks}
      tasksEmptyTitle={text.tasksEmpty}
      tanksHeading={text.tanks}
      tanks={[]}
      tanksEmptyTitle={text.tanksEmpty}
    />
  );
}
