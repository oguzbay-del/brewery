import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button, DataTable, SelectField, StateView, SummaryCard } from '../../kit';
import type { DataTableColumn, SelectFieldOption } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import { createReportRun, getReportRun, listReportDefinitions } from './api';
import type { ReportDefinition, ReportRun } from './api';
import './E26Screen.css';
import { Heading } from '../../kit/Elements/Elements';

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
  periodDetails?: ReactNode;
  periodDisabled?: boolean;
  generateDisabled?: boolean;
  onPeriodChange?: (value: string) => void;
  onOpenReport?: (id: string) => void;
  onGenerateRegulatory?: () => void;
  onRetry?: () => void;
  /**
   * Workspace of the screen.
   * When it is set, the screen reads the report definitions from the server and
   * the regulatory action starts a report run on the server.
   */
  workspaceId?: string;
}

export function E26Screen({
  text,
  state = 'ready',
  metrics,
  reports,
  periodOptions,
  period,
  periodDetails,
  periodDisabled,
  generateDisabled,
  onPeriodChange,
  onOpenReport,
  onGenerateRegulatory,
  onRetry,
  workspaceId,
}: E26ScreenProps) {
  const dashId = useId();
  const reportsId = useId();
  const regId = useId();
  const [definitions, setDefinitions] = useState<ReportDefinition[]>([]);
  const [run, setRun] = useState<ReportRun | null>(null);
  const [runPending, setRunPending] = useState(false);
  const [runFailed, setRunFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    if (workspaceId !== undefined && workspaceId !== '') {
      listReportDefinitions(workspaceId, { signal: controller.signal })
        .then((page) => {
          setDefinitions(page.items);
        })
        .catch(() => {
          setDefinitions([]);
        });
    }
    return () => {
      controller.abort();
    };
  }, [workspaceId]);

  async function handleRunReport() {
    onGenerateRegulatory?.();
    if (workspaceId === undefined || workspaceId === '' || runPending) {
      return;
    }
    const definition = definitions.find((item) => item.kind === 'regulatory') ?? definitions[0];
    const format = definition?.formats[0];
    if (definition === undefined || format === undefined) {
      setRun(null);
      setRunFailed(true);
      return;
    }
    setRunPending(true);
    setRunFailed(false);
    setRun(null);
    try {
      const created = await createReportRun(workspaceId, {
        definition_id: definition.id,
        parameters: {},
        format,
      });
      setRun(await getReportRun(workspaceId, created.id));
    } catch {
      setRun(null);
      setRunFailed(true);
    } finally {
      setRunPending(false);
    }
  }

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
        {/* The metrics come with a finished run. Before it there is no heading alone. */}
        {metrics.length > 0 && (
          <section className="e26-section" aria-labelledby={dashId}>
            <Heading level={2} id={dashId} className="e26-section-title">
              {text.dashboardTitle}
            </Heading>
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
        )}
        <section className="e26-section" aria-labelledby={reportsId}>
          <div className="e26-section-head">
            <Heading level={2} id={reportsId} className="e26-section-title">
              {text.reportsTitle}
            </Heading>
            <SelectField
              label={text.periodLabel}
              placeholder={text.periodPlaceholder}
              options={periodOptions}
              value={period}
              onChange={onPeriodChange}
              isDisabled={periodDisabled}
            />
          </div>
          {periodDetails}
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
          <Heading level={2} id={regId} className="e26-section-title">
            {text.regulatoryTitle}
          </Heading>
          <p className="e26-regulatory-text">{text.regulatoryDescription}</p>
          <div>
            <Button
              isDisabled={generateDisabled}
              onPress={() => {
                void handleRunReport();
              }}
            >
              {text.regulatoryAction}
            </Button>
          </div>
          {run !== null && (
            <p className="e26-regulatory-text" role="status">
              {run.status}
            </p>
          )}
          {runFailed && (
            <p className="e26-regulatory-text" role="alert">
              {text.errorDescription}
            </p>
          )}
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
