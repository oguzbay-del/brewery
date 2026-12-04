import { Button, DataTable, StateView, SummaryCard } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E45Screen.css';

export interface E45TankRow {
  id: string;
  tank: string;
  batch: string;
  stage: string;
  temperature: string;
  gravity: string;
  pressure: string;
  note: string;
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
  columns: {
    tank: string;
    batch: string;
    stage: string;
    temperature: string;
    gravity: string;
    pressure: string;
    note: string;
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
  rows?: E45TankRow[];
  summaries?: E45Summary[];
  onPrint?: () => void;
  onRetry?: () => void;
}

export function E45Screen({
  text,
  state = 'ready',
  rows = [],
  summaries = [],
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
            { id: 'tank', header: text.columns.tank, render: (r) => r.tank, isRowHeader: true },
            { id: 'batch', header: text.columns.batch, render: (r) => r.batch },
            { id: 'stage', header: text.columns.stage, render: (r) => r.stage },
            {
              id: 'temperature',
              header: text.columns.temperature,
              render: (r) => r.temperature,
              numeric: true,
            },
            {
              id: 'gravity',
              header: text.columns.gravity,
              render: (r) => r.gravity,
              numeric: true,
            },
            {
              id: 'pressure',
              header: text.columns.pressure,
              render: (r) => r.pressure,
              numeric: true,
            },
            { id: 'note', header: text.columns.note, render: (r) => r.note },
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
      {body}
    </main>
  );
}
