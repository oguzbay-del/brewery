import { Button, DataTable, StateView, SummaryCard } from '../../kit';
import { formatGravity, formatNumber, isGravityCode, withUnit } from '../../i18n/numbers';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E45Screen.css';

export interface E45TankTourAlert {
  code: string;
  severity: string;
}

export interface E45TankTourMeasurement {
  kind: string;
  value: number;
  unit: string;
  at: string;
}

export interface E45TankTourRow {
  id: string;
  vesselName: string;
  status: string;
  batchName?: string | null;
  daysInVessel?: number | null;
  lastMeasurement?: E45TankTourMeasurement | null;
  alerts?: E45TankTourAlert[];
  nextTask?: { name: string; plannedEndAt: string; plannedEndLabel?: string } | null;
}

export interface E45Summary {
  label: string;
  value: string;
  unit?: string;
  description?: string;
}

export interface E45Text {
  title: string;
  description: string;
  tableLabel: string;
  printLabel: string;
  tourDateLabel?: string;
  columns: {
    vessel: string;
    batch: string;
    daysInVessel: string;
    lastMeasurement: string;
    status: string;
    alerts: string;
    nextTask?: string;
  };
  loadingTitle: string;
  emptyTitle: string;
  emptyDescription?: string;
  errorTitle: string;
  errorDescription?: string;
  retryLabel: string;
  permissionTitle: string;
  permissionDescription?: string;
}

export interface E45ScreenProps {
  text: E45Text;
  state?: 'ready' | 'loading' | 'error' | 'permission';
  rows?: E45TankTourRow[];
  summaries?: E45Summary[];
  tourDate?: { value: string; label: string };
  onPrint?: () => void;
  onRetry?: () => void;
}

function measurementLabel(measurement?: E45TankTourMeasurement | null): string {
  if (!measurement) return '-';
  // The unit of these kinds already names the value: "SG (sg)" says the same thing twice.
  const named = ['sg', 'temp_c', 'ph'].includes(measurement.kind);
  const value =
    isGravityCode(measurement.kind) || isGravityCode(measurement.unit)
      ? formatGravity(measurement.value)
      : formatNumber(measurement.value);
  return `${withUnit(value, measurement.unit)}${named ? '' : ` (${measurement.kind})`}`;
}

function alertsLabel(alerts?: E45TankTourAlert[]): string {
  if (!alerts || alerts.length === 0) return '-';
  return alerts.map((alert) => `${alert.severity}: ${alert.code}`).join(', ');
}

export function E45Screen({
  text,
  state = 'ready',
  rows = [],
  summaries = [],
  tourDate,
  onPrint,
  onRetry,
}: E45ScreenProps) {
  const header = (
    <PageHeader
      title={text.title}
      description={text.description}
      actions={
        state === 'ready' && rows.length > 0 && onPrint ? (
          <Button variant="secondary" onPress={onPrint} className="e45-no-print">
            {text.printLabel}
          </Button>
        ) : undefined
      }
    />
  );

  let body;
  if (state === 'loading') {
    body = <StateView kind="loading" title={text.loadingTitle} />;
  } else if (state === 'error') {
    body = (
      <StateView
        kind="error"
        title={text.errorTitle}
        description={text.errorDescription}
        action={
          onRetry ? (
            <Button variant="secondary" onPress={onRetry}>
              {text.retryLabel}
            </Button>
          ) : undefined
        }
      />
    );
  } else if (state === 'permission') {
    body = (
      <StateView
        kind="error"
        title={text.permissionTitle}
        description={text.permissionDescription}
      />
    );
  } else {
    body = (
      <>
        {summaries.length > 0 && (
          <div className="e45-summaries">
            {summaries.map((s) => (
              <SummaryCard key={s.label} {...s} />
            ))}
          </div>
        )}
        <DataTable
          aria-label={text.tableLabel}
          rows={rows}
          columns={[
            {
              id: 'vesselName',
              header: text.columns.vessel,
              render: (r) => r.vesselName,
              isRowHeader: true,
            },
            { id: 'batchName', header: text.columns.batch, render: (r) => r.batchName ?? '-' },
            {
              id: 'daysInVessel',
              header: text.columns.daysInVessel,
              render: (r) => r.daysInVessel ?? '-',
              numeric: true,
            },
            {
              id: 'lastMeasurement',
              header: text.columns.lastMeasurement,
              render: (r) => measurementLabel(r.lastMeasurement),
            },
            { id: 'status', header: text.columns.status, render: (r) => r.status },
            { id: 'alerts', header: text.columns.alerts, render: (r) => alertsLabel(r.alerts) },
            ...(text.columns.nextTask
              ? [
                  {
                    id: 'nextTask',
                    header: text.columns.nextTask,
                    render: (row: E45TankTourRow) => {
                      const task = row.nextTask;
                      if (!task) return '–';
                      return (
                        <>
                          <span>{task.name}</span>
                          {task.plannedEndLabel && (
                            <>
                              <br />
                              <time dateTime={task.plannedEndAt}>{task.plannedEndLabel}</time>
                            </>
                          )}
                        </>
                      );
                    },
                  },
                ]
              : []),
          ]}
          emptyState={
            <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
          }
        />
      </>
    );
  }

  return (
    <main className="e45-screen" data-screen="E45" data-pane="pane-tt">
      {header}
      {state === 'ready' && tourDate && text.tourDateLabel && (
        <p>
          {text.tourDateLabel}: <time dateTime={tourDate.value}>{tourDate.label}</time>
        </p>
      )}
      {body}
    </main>
  );
}
