import { useEffect, useRef, useState } from 'react';
import { formatNumber } from '../../i18n/numbers';
import { newUuid } from '../../api/client';
import { useTranslate } from '../../i18n/useText';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { INVENTORY_HASH } from '../../shell/screenLinks';
import { ApiError } from '../../api/errors';
import { StateView, TextField } from '../../kit';
import {
  createReportRun,
  getReportRun,
  listReportDefinitions,
  type ReportDefinition,
  type ReportRun,
} from './api';
import { E26Screen, type E26Metric } from './E26Screen';
import { e26Text, e26Titles, type E26Titles } from './text';
import { FieldSet, Heading, Legend, List, ListItem, TextLink } from '../../kit/Elements/Elements';

const POLL_MS = 2_000;
const LIMIT_MS = 60_000;

type Load =
  { kind: 'loading' | 'error' | 'permission' } | { kind: 'ready'; definition?: ReportDefinition };
type Dates = { from: string; to: string };
type VisibleRun = { value: ReportRun; dates: Dates };
type Candidate = { key: string; dateRange: Dates; definitionId: string; format: string };
type Preset = 'today' | 'week';
type Period = Preset | 'custom';

function dateString(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

function datesFor(period: Preset): Dates {
  const to = new Date();
  const from = new Date(to);
  if (period === 'week') from.setDate(from.getDate() - 6);
  return { from: dateString(from), to: dateString(to) };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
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

function widgets(value: ReportRun | undefined, titles: E26Titles): E26Metric[] {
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
        label: titles.report(widget.id, widget.title),
        value: formatNumber(widget.value),
        unit: 'unit' in widget && typeof widget.unit === 'string' ? widget.unit : undefined,
      },
    ];
  });
}

function breakdowns(run: ReportRun | undefined, titles: E26Titles) {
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
      return [
        {
          code: item.status,
          label: titles.batchStatus(item.status),
          count: item.count,
        },
      ];
    });
    return items.length
      ? [{ id: widget.id, title: titles.report(widget.id, widget.title), items }]
      : [];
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

/**
 * The other reports of the panel (`pane-rp`). Lot traceability starts from a lot of the stock
 * list, and the cost report belongs to the module of the costs.
 */
function RelatedReports() {
  const translate = useTranslate();
  const production = useModuleAccess('production');
  const costs = useModuleAccess('cost_reports');
  const shown = (access: typeof production) => access !== 'off' && access !== 'loading';
  const links = [
    ...(shown(production)
      ? [{ href: INVENTORY_HASH, label: translate('ui.reports.lot_traceability_report') }]
      : []),
    ...(shown(costs)
      ? [{ href: '#/production/costs', label: translate('ui.reports.cost_report') }]
      : []),
  ];
  return (
    <List>
      {links.map((link) => (
        <ListItem key={link.href}>
          <TextLink href={link.href}>{link.label}</TextLink>
        </ListItem>
      ))}
    </List>
  );
}

export function E26Route({ workspaceId }: { workspaceId: string }) {
  return <E26RouteContent key={workspaceId} workspaceId={workspaceId} />;
}

function E26RouteContent({ workspaceId }: { workspaceId: string }) {
  const text = e26Text();
  const titles = e26Titles();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<Period>('today');
  const [customDates, setCustomDates] = useState<Dates>({ from: '', to: '' });
  const [run, setRun] = useState<VisibleRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const active = useRef<AbortController | null>(null);
  const [candidate, setCandidate] = useState<Candidate>();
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
  const customValid =
    validDate(customDates.from) && validDate(customDates.to) && customDates.from <= customDates.to;
  const locked = busy || !!candidate || !!resumable;
  const invalidRange = period === 'custom' && !customValid;
  const canGenerate = !busy && (resumable || candidate || !invalidRange);

  async function start() {
    if (!definition || !format || !canRun || active.current || !canGenerate) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(true);
    setNotice(undefined);
    let intent = candidate;
    const dates = resumable
      ? run.dates
      : (intent?.dateRange ?? (period === 'custom' ? customDates : datesFor(period)));
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      controller.abort();
      setNotice(intent ? text.retryPending : text.timeout);
      setBusy(false);
    }, LIMIT_MS);
    signal.addEventListener('abort', () => clearTimeout(deadline), { once: true });
    try {
      let value: ReportRun;
      if (resumable) {
        value = await getReportRun(workspaceId, run.value.id, { signal });
      } else {
        setRun(null);
        intent ??= {
          key: newUuid(),
          dateRange: dates,
          definitionId: definition.id,
          format,
        };
        setCandidate(intent);
        value = await createReportRun(
          workspaceId,
          {
            definition_id: intent.definitionId,
            parameters: intent.dateRange,
            format: intent.format,
          },
          { signal, idempotencyKey: intent.key },
        );
        if (!signal.aborted) {
          intent = undefined;
          setCandidate(undefined);
        }
      }
      while (!signal.aborted) {
        setRun({ value, dates });
        if (!isPending(value)) break;
        await delay(signal);
        value = await getReportRun(workspaceId, value.id, { signal });
      }
    } catch (error: unknown) {
      if (!signal.aborted) {
        if (error instanceof ApiError && [400, 401, 403, 404, 422].includes(error.status)) {
          intent = undefined;
          setCandidate(undefined);
        }
        setNotice(
          error instanceof ApiError && error.status === 403
            ? text.permissionTitle
            : intent
              ? text.retryPending
              : text.failed,
        );
      }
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
  const breakdown = breakdowns(current, titles);
  return (
    <>
      <E26Screen
        text={{
          ...text,
          regulatoryAction: busy
            ? text.running
            : resumable
              ? text.check
              : candidate
                ? text.retry
                : text.regulatoryAction,
        }}
        state={load.kind}
        metrics={widgets(current, titles)}
        reports={
          run && current?.status === 'done'
            ? [
                {
                  id: current.id,
                  name: definition
                    ? titles.report(definition.id, definition.title)
                    : text.regulatoryTitle,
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
          { value: 'custom', label: text.custom },
        ].filter((option) => !candidate || option.value === period)}
        period={period}
        periodDisabled={busy || !!resumable}
        generateDisabled={!canGenerate}
        periodDetails={
          period === 'custom' && (
            <FieldSet disabled={locked}>
              <Legend>{text.custom}</Legend>
              <TextField
                label={text.dateFrom}
                type="date"
                value={customDates.from}
                onChange={(from) => {
                  if (!locked) setCustomDates((current) => ({ ...current, from }));
                }}
              />
              <TextField
                label={text.dateTo}
                type="date"
                value={customDates.to}
                onChange={(to) => {
                  if (!locked) setCustomDates((current) => ({ ...current, to }));
                }}
              />
              {invalidRange && <p>{text.invalidRange}</p>}
            </FieldSet>
          )
        }
        onPeriodChange={(value) => {
          if (
            !active.current &&
            !resumable &&
            !candidate &&
            (value === 'today' || value === 'week' || value === 'custom')
          )
            setPeriod(value);
        }}
        onGenerateRegulatory={() => void start()}
        onOpenReport={() => details.current?.focus()}
        onRetry={() => {
          setLoad({ kind: 'loading' });
          setAttempt((value) => value + 1);
        }}
      />
      {load.kind === 'ready' && <RelatedReports />}
      {(status || notice || download) && (
        <section aria-label={text.details} ref={details} tabIndex={-1}>
          {status && <p role="status">{status}</p>}
          {notice && <p role="alert">{notice}</p>}
          {breakdown.map((widget) => (
            <div key={widget.id}>
              <Heading level={3}>{widget.title}</Heading>
              <List>
                {widget.items.map((item) => (
                  <ListItem key={item.code}>
                    {item.label}: {item.count}
                  </ListItem>
                ))}
              </List>
            </div>
          ))}
          {download && <TextLink href={download}>{text.download}</TextLink>}
        </section>
      )}
    </>
  );
}
