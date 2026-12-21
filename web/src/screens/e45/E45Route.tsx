import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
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

function rows(tour: TankTour): E45TankTourRow[] {
  return tour.items.map((item) => ({
    id: item.vessel_id,
    vesselName: item.vessel_name,
    status: item.status,
    batchName: item.batch_name,
    daysInVessel: item.days_in_vessel,
    lastMeasurement: item.last_measurement,
    alerts: item.alerts,
  }));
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
  const text = e45Text();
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
      state={load.kind}
      rows={load.kind === 'ready' ? rows(load.tour) : []}
      onPrint={() => window.print()}
      onRetry={() => {
        setLoad({ kind: 'loading' });
        setAttempt((current) => current + 1);
      }}
    />
  );
}
