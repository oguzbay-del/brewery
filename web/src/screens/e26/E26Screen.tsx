import { useId } from 'react';
import { Button, DataTable, SelectField, StateView, SummaryCard } from '../../kit';
import type { DataTableColumn, SelectFieldOption } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E26Screen.css';

export interface E26Metric {
  id: string;
  label: string;
  value: string;
  unit?: string;
  description?: string;
}

export interface E26Report {
  id: string;
  name: string;
  period: string;
  status: string;
  updatedAt: string;
}

export interface E26Text {
  title: string;
  description: string;
  dashboardTitle: string;
  reportsTitle: string;
  reportsLabel: string;
  periodLabel: string;
  periodPlaceholder: string;
  regulatoryTitle: string;
  regulatoryDescription: string;
  regulatoryAction: string;
  columnName: string;
  columnPeriod: string;
  columnStatus: string;
  columnUpdated: string;
  columnActions: string;
  openReport: string;
  loadingTitle: string;
  loadingDescription: string;
  emptyTitle: string;
  emptyDescription: string;
  errorTitle: string;
  errorDescription: string;
  retry: string;
  permissionTitle: string;
  permissionDescription: string;
}

export interface E26ScreenProps {
  text: E26Text;
  state?: 'ready' | 'loading' | 'error' | 'permission';
  metrics: E26Metric[];
  reports: E26Report[];
  periodOptions: SelectFieldOption[];
  period: string | null;
  onPeriodChange?: (value: string) => void;
  onOpenReport?: (id: string) => void;
  onGenerateRegulatory?: () => void;
  onRetry?: () => void;
}

export function E26Screen({
  text,
  state = 'ready',
  metrics,
  reports,
  periodOptions,
  period,
  onPeriodChange,
  onOpenReport,
  onGenerateRegulatory,
  onRetry,
}: E26ScreenProps) {
  const dashId = useId();
  const reportsId = useId();
  const regId = useId();

  const columns: DataTableColumn<E26Report>[] = [
    { id: 'name', header: text.columnName, isRowHeader: true, render: (r) => r.name },
    { id: 'period', header: text.columnPeriod, render: (r) => r.period },
    { id: 'status', header: text.columnStatus, render: (r) => r.status },
    { id: 'updatedAt', header: text.columnUpdated, render: (r) => r.updatedAt },
    {
      id: 'actions',
      header: text.columnActions,
      render: (r) => (
        <Button variant="plain" size="sm" onPress={() => onOpenReport?.(r.id)}>
          {text.openReport}
        </Button>
      ),
    },
  ];

  let body;
  if (state === 'loading') {
    body = (
      <StateView kind="loading" title={text.loadingTitle} description={text.loadingDescription} />
    );
  } else if (state === 'error') {
    body = (
      <StateView
        kind="error"
        title={text.errorTitle}
        description={text.errorDescription}
        action={onRetry && <Button onPress={onRetry}>{text.retry}</Button>}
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
        <section className="e26-section" aria-labelledby={dashId}>
          <h2 id={dashId} className="e26-section-title">
            {text.dashboardTitle}
          </h2>
          <div className="e26-metrics">
            {metrics.map((m) => (
              <SummaryCard
                key={m.id}
                label={m.label}
                value={m.value}
                unit={m.unit}
                description={m.description}
              />
            ))}
          </div>
        </section>
        <section className="e26-section" aria-labelledby={reportsId}>
          <div className="e26-section-head">
            <h2 id={reportsId} className="e26-section-title">
              {text.reportsTitle}
            </h2>
            <SelectField
              label={text.periodLabel}
              placeholder={text.periodPlaceholder}
              options={periodOptions}
              value={period}
              onChange={onPeriodChange}
            />
          </div>
          <DataTable
            aria-label={text.reportsLabel}
            columns={columns}
            rows={reports}
            emptyState={
              <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
            }
          />
        </section>
        <section className="e26-section e26-regulatory" aria-labelledby={regId}>
          <h2 id={regId} className="e26-section-title">
            {text.regulatoryTitle}
          </h2>
          <p className="e26-regulatory-text">{text.regulatoryDescription}</p>
          <div>
            <Button onPress={onGenerateRegulatory}>{text.regulatoryAction}</Button>
          </div>
        </section>
      </>
    );
  }

  return (
    <div className="e26-screen" data-state={state}>
      <PageHeader title={text.title} description={text.description} />
      {body}
    </div>
  );
}
