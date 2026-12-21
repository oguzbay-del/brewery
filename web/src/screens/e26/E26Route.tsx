import { useEffect, useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { StateView } from '../../kit';
import {
  createReportRun,
  getReportRun,
  listReportDefinitions,
  type ReportDefinition,
  type ReportRun,
} from './api';
import { E26Screen, type E26Metric } from './E26Screen';
import { e26Text } from './text';

const POLL_MS = 2_000;
const LIMIT_MS = 60_000;

type Load =
  { kind: 'loading' | 'error' | 'permission' } | { kind: 'ready'; definition?: ReportDefinition };
type Dates = { from: string; to: string };
type VisibleRun = { value: ReportRun; dates: Dates };
type Candidate = { key: string; identity: string };
type Period = 'today' | 'week';

function dateString(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

function datesFor(period: Period): Dates {
  const to = new Date();
  const from = new Date(to);
  if (period === 'week') from.setDate(from.getDate() - 6);
  return { from: dateString(from), to: dateString(to) };
}

function isPending(run: ReportRun): boolean {
  return run.status === 'queued' || run.status === 'running';
}

function delay(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, POLL_MS);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function widgets(value: ReportRun | undefined): E26Metric[] {
  if (value?.status !== 'done') return [];
  return (value.widgets ?? []).flatMap((widget) => {
    if (
      typeof widget !== 'object' ||
      widget === null ||
      !('kind' in widget) ||
      widget.kind !== 'metric'
    )
      return [];
    if (
      !('id' in widget) ||
      typeof widget.id !== 'string' ||
      !('title' in widget) ||
      typeof widget.title !== 'string' ||
      !('value' in widget) ||
      typeof widget.value !== 'number' ||
      !Number.isFinite(widget.value)
    )
      return [];
    return [
      {
        id: widget.id,
        label: widget.title,
        value: String(widget.value),
        unit: 'unit' in widget && typeof widget.unit === 'string' ? widget.unit : undefined,
      },
    ];
  });
}

function breakdowns(run?: ReportRun) {
  if (run?.status !== 'done') return [];
  return (run.widgets ?? []).flatMap((widget) => {
    if (
      !widget ||
      typeof widget !== 'object' ||
      !('kind' in widget) ||
      widget.kind !== 'breakdown' ||
      !('id' in widget) ||
      typeof widget.id !== 'string' ||
      !('title' in widget) ||
      typeof widget.title !== 'string' ||
      !('items' in widget) ||
      !Array.isArray(widget.items)
    )
      return [];
    const items = (widget.items as unknown[]).flatMap((item) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('status' in item) ||
        typeof item.status !== 'string' ||
        !('count' in item) ||
        typeof item.count !== 'number' ||
        !Number.isFinite(item.count)
      )
        return [];
      return [{ status: item.status, count: item.count }];
    });
    return items.length ? [{ id: widget.id, title: widget.title, items }] : [];
  });
}

function downloadUrl(run?: ReportRun): string | undefined {
  if (run?.status !== 'done' || !run.download?.url) return undefined;
  try {
    const url = new URL(run.download.url);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function E26Route({ workspaceId }: { workspaceId: string }) {
  return <E26RouteContent key={workspaceId} workspaceId={workspaceId} />;
}

function E26RouteContent({ workspaceId }: { workspaceId: string }) {
  const text = e26Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<Period>('today');
  const [run, setRun] = useState<VisibleRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const active = useRef<AbortController | null>(null);
  const candidate = useRef<Candidate | undefined>(undefined);
  const details = useRef<HTMLElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    listReportDefinitions(workspaceId, { signal: controller.signal })
      .then(({ items }) => {
        if (!controller.signal.aborted) {
          setLoad({
            kind: 'ready',
            definition: items.find((item) => item.id === 'production-summary'),
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({
            kind: error instanceof ApiError && error.status === 403 ? 'permission' : 'error',
          });
        }
      });
    return () => controller.abort();
  }, [workspaceId, attempt]);

  useEffect(
    () => () => {
      const controller = active.current;
      active.current = null;
      controller?.abort();
    },
    [],
  );

  const definition = load.kind === 'ready' ? load.definition : undefined;
  const format = definition?.formats.includes('json')
    ? 'json'
    : definition?.formats.includes('csv')
      ? 'csv'
      : undefined;
  const canRun =
    definition &&
    format &&
    ['from', 'to'].every((name) =>
      definition.parameters.some((p) => p.name === name && p.type === 'date'),
    ) &&
    definition.parameters.every(
      (p) => !p.required || (p.type === 'date' && (p.name === 'from' || p.name === 'to')),
    );
  const resumable = run && isPending(run.value);

  async function start() {
    if (!definition || !format || !canRun || active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(true);
    setNotice(undefined);
    const dates = resumable ? run.dates : datesFor(period);
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      controller.abort();
      setNotice(text.timeout);
      setBusy(false);
    }, LIMIT_MS);
    signal.addEventListener('abort', () => clearTimeout(deadline), { once: true });
    try {
      let value: ReportRun;
      if (resumable) {
        value = await getReportRun(workspaceId, run.value.id, { signal });
      } else {
        setRun(null);
        const identity = JSON.stringify([definition.id, format, dates]);
        if (candidate.current?.identity !== identity)
          candidate.current = { identity, key: newUuid() };
        value = await createReportRun(
          workspaceId,
          { definition_id: definition.id, parameters: dates, format },
          { signal, idempotencyKey: candidate.current.key },
        );
        if (!signal.aborted) candidate.current = undefined;
      }
      while (!signal.aborted) {
        setRun({ value, dates });
        if (!isPending(value)) break;
        await delay(signal);
        value = await getReportRun(workspaceId, value.id, { signal });
      }
    } catch (error: unknown) {
      if (!signal.aborted)
        setNotice(
          error instanceof ApiError && error.status === 403 ? text.permissionTitle : text.failed,
        );
    } finally {
      clearTimeout(deadline);
      if (active.current === controller) {
        active.current = null;
        if (!timedOut) setBusy(false);
      }
    }
  }

  if (load.kind === 'ready' && !canRun) {
    return <StateView kind="empty" title={text.unavailable} />;
  }
  const current = run?.value;
  const states = {
    queued: text.queued,
    running: text.running,
    done: text.done,
    failed: text.failed,
    expired: text.expired,
  };
  const status =
    current && Object.hasOwn(states, current.status)
      ? states[current.status as keyof typeof states]
      : undefined;
  const download = downloadUrl(current);
  const breakdown = breakdowns(current);
  return (
    <>
      <E26Screen
        text={{
          ...text,
          regulatoryAction: busy ? text.running : resumable ? text.check : text.regulatoryAction,
        }}
        state={load.kind}
        metrics={widgets(current)}
        reports={
          run && current?.status === 'done'
            ? [
                {
                  id: current.id,
                  name: definition?.title ?? text.regulatoryTitle,
                  period: `${run.dates.from} – ${run.dates.to}`,
                  status: text.done,
                  updatedAt: current.created_at,
                },
              ]
            : []
        }
        periodOptions={[
          { value: 'today', label: text.today },
          { value: 'week', label: text.week },
        ]}
        period={period}
        onPeriodChange={(value) => {
          if (!active.current && !resumable && (value === 'today' || value === 'week'))
            setPeriod(value);
        }}
        onGenerateRegulatory={() => void start()}
        onOpenReport={() => details.current?.focus()}
        onRetry={() => {
          setLoad({ kind: 'loading' });
          setAttempt((value) => value + 1);
        }}
      />
      {(status || notice || download) && (
        <section aria-label={text.details} ref={details} tabIndex={-1}>
          {status && <p role="status">{status}</p>}
          {notice && <p role="alert">{notice}</p>}
          {breakdown.map((widget) => (
            <div key={widget.id}>
              <h3>{widget.title}</h3>
              <ul>
                {widget.items.map((item) => (
                  <li key={item.status}>
                    {item.status}: {item.count}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {download && <a href={download}>{text.download}</a>}
        </section>
      )}
    </>
  );
}
