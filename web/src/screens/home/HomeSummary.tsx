import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { batchStepName } from '../../batches/stepNames';
import { resolveLocale } from '../../i18n/catalog';
import { useText } from '../../i18n/useText';
import { Button, StateView, SummaryCard } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { useWorkspace } from '../../workspace/useWorkspace';
import { getOperatorToday, type OperatorToday } from '../e19/api';
import { e19Text } from '../e19/text';
import './HomeSummary.css';

type Load =
  { key: string; kind: 'ready'; today: OperatorToday } | { key: string; kind: 'failed' | 'denied' };

function Cards({ today }: { today: OperatorToday }) {
  const locale = resolveLocale();
  const stepKinds = e19Text(locale).stepKinds;
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const time = (value: string) => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : clock.format(parsed);
  };
  const labels = {
    brewDays: useText('ui.home.brew_days'),
    active: useText('ui.home.active_batches'),
    due: useText('ui.home.due_steps'),
    unread: useText('ui.home.unread'),
  };
  const brewDay = today.brew_days[0];
  // The server sends the due tasks in time order.
  const due = today.due_tasks[0];
  const notice = today.notifications[0];
  return (
    <div className="home-summary__grid">
      <SummaryCard
        label={labels.brewDays}
        value={String(today.brew_days.length)}
        description={
          brewDay &&
          [time(brewDay.planned_at), brewDay.recipe_name]
            .concat(brewDay.next_step ? [batchStepName({ name: brewDay.next_step }, locale)] : [])
            .join(' · ')
        }
      />
      <SummaryCard label={labels.active} value={String(today.active_batches.length)} />
      <SummaryCard
        label={labels.due}
        value={String(today.due_tasks.length)}
        description={due && `${time(due.due_at)} · ${stepKinds[due.kind] ?? due.kind}`}
      />
      <SummaryCard
        label={labels.unread}
        value={String(today.unread_notification_count)}
        description={notice?.title}
      />
    </div>
  );
}

function Summary({ workspaceId }: { workspaceId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);
  const key = `${workspaceId}:${attempt}`;
  const loading = useText('ui.home.loading');
  const failed = useText('ui.home.error');
  const retry = useText('ui.home.retry');
  const empty = useText('ui.home.empty');
  const title = useText('ui.home.summary');

  useEffect(() => {
    const controller = new AbortController();
    getOperatorToday(workspaceId, undefined, controller.signal).then(
      (today) => {
        if (!controller.signal.aborted) setLoad({ key, kind: 'ready', today });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ key, kind: denied ? 'denied' : 'failed' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, key]);

  const current = load?.key === key ? load : null;
  // A user without the permission sees the rest of Home.
  if (current?.kind === 'denied') return null;
  let body;
  if (!current) {
    body = <StateView kind="loading" title={loading} />;
  } else if (current.kind !== 'ready') {
    body = (
      <StateView
        kind="error"
        title={failed}
        action={
          <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
            {retry}
          </Button>
        }
      />
    );
  } else {
    const { today } = current;
    const nothing =
      today.brew_days.length === 0 &&
      today.active_batches.length === 0 &&
      today.due_tasks.length === 0 &&
      today.unread_notification_count === 0;
    body = nothing ? <StateView kind="empty" title={empty} /> : <Cards today={today} />;
  }
  return (
    <section className="home-summary" aria-label={title}>
      {body}
    </section>
  );
}

/** The summary cards of Home: the data of the server Today aggregate (API: today_get). */
export function HomeSummary() {
  const workspace = useWorkspace();
  const access = useModuleAccess('core');
  if (workspace.status !== 'ready' || (access !== 'on' && access !== 'read_only')) return null;
  return <Summary workspaceId={workspace.workspaceId} />;
}
