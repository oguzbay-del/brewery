import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { batchStepName } from '../../batches/stepNames';
import { resolveLocale } from '../../i18n/catalog';
import { getTankTour, type TankTour } from './api';
import { E45Screen, type E45TankTourRow } from './E45Screen';
import { e45Text } from './text';

export interface E45RouteProps {
  workspaceId: string;
  date?: string;
}

type Load =
  { kind: 'loading' } | { kind: 'ready'; tour: TankTour } | { kind: 'error' | 'permission' };

function localDate(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function tourDate(value: string, locale: ReturnType<typeof resolveLocale>) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const day = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return undefined;
  return {
    value,
    label: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(day),
  };
}

function rows(tour: TankTour, locale: ReturnType<typeof resolveLocale>): E45TankTourRow[] {
  const text = e45Text(locale);
  const formatter = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  return tour.items.map((item) => ({
    id: item.vessel_id,
    vesselName: item.vessel_name,
    status: text.statuses[item.status] ?? item.status,
    batchName: item.batch_name,
    daysInVessel: item.days_in_vessel,
    lastMeasurement: item.last_measurement,
    alerts: item.alerts.map((alert) => ({
      code: text.alertCodes[alert.code] ?? alert.code,
      severity: text.severities[alert.severity] ?? alert.severity,
    })),
    nextTask: item.next_task
      ? {
          name: batchStepName(item.next_task),
          plannedEndAt: item.next_task.planned_end_at,
          plannedEndLabel: plannedEndLabel(item.next_task.planned_end_at, formatter),
        }
      : null,
  }));
}

function plannedEndLabel(value: string, formatter: Intl.DateTimeFormat): string | undefined {
  const end = new Date(value);
  return Number.isNaN(end.getTime()) ? undefined : formatter.format(end);
}

export function E45Route({ workspaceId, date = localDate(new Date()) }: E45RouteProps) {
  return (
    <E45RouteContent
      key={JSON.stringify([workspaceId, date])}
      workspaceId={workspaceId}
      date={date}
    />
  );
}

function E45RouteContent({ workspaceId, date }: { workspaceId: string; date: string }) {
  const locale = resolveLocale();
  const text = e45Text(locale);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getTankTour(workspaceId, date, controller.signal)
      .then((tour) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', tour });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({
            kind: error instanceof ApiError && error.status === 403 ? 'permission' : 'error',
          });
        }
      });
    return () => controller.abort();
  }, [workspaceId, date, attempt]);

  return (
    <E45Screen
      text={text}
      tourDate={load.kind === 'ready' ? tourDate(load.tour.date, locale) : undefined}
      state={load.kind}
      rows={load.kind === 'ready' ? rows(load.tour, locale) : []}
      onPrint={() => window.print()}
      onRetry={() => {
        setLoad({ kind: 'loading' });
        setAttempt((current) => current + 1);
      }}
    />
  );
}
