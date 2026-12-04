import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { DataTable, SelectField, StateView, StatusBadge, TextField } from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E42Screen.css';

export interface E42AuditEntry {
  id: string;
  occurredAt: string;
  actor: string;
  action: string;
  target: string;
  outcomeLabel: string;
  outcomeTone: StatusTone;
}

export interface E42FilterOption {
  label: string;
  value: string;
}

export interface E42Text {
  title: string;
  description?: string;
  tableLabel: string;
  columns: { occurredAt: string; actor: string; action: string; target: string; outcome: string };
  filters: {
    actorLabel: string;
    actorPlaceholder?: string;
    actionLabel: string;
    actionPlaceholder?: string;
  };
  loading: { title: string; description?: string };
  empty: { title: string; description?: string };
  error: { title: string; description?: string };
  permission: { title: string; description?: string };
}

export interface E42ScreenProps {
  text: E42Text;
  state: 'ready' | 'loading' | 'error' | 'permission';
  entries: E42AuditEntry[];
  actorQuery: string;
  onActorQueryChange: (value: string) => void;
  actionOptions: E42FilterOption[];
  actionFilter: string | null;
  onActionFilterChange: (value: string) => void;
  /** Rendered inside the error state, for example a retry button. */
  errorAction?: ReactNode;
}

export function E42Screen({
  text,
  state,
  entries,
  actorQuery,
  onActorQueryChange,
  actionOptions,
  actionFilter,
  onActionFilterChange,
  errorAction,
}: E42ScreenProps) {
  const columns = useMemo<DataTableColumn<E42AuditEntry>[]>(
    () => [
      { id: 'occurredAt', header: text.columns.occurredAt, render: (r) => r.occurredAt },
      { id: 'actor', header: text.columns.actor, isRowHeader: true, render: (r) => r.actor },
      { id: 'action', header: text.columns.action, render: (r) => r.action },
      { id: 'target', header: text.columns.target, render: (r) => r.target },
      {
        id: 'outcome',
        header: text.columns.outcome,
        render: (r) => <StatusBadge tone={r.outcomeTone} label={r.outcomeLabel} />,
      },
    ],
    [text.columns],
  );

  let body: ReactNode;
  if (state === 'loading') {
    body = <StateView kind="loading" {...text.loading} />;
  } else if (state === 'error') {
    body = <StateView kind="error" {...text.error} action={errorAction} />;
  } else if (state === 'permission') {
    body = <StateView kind="error" {...text.permission} />;
  } else {
    body = (
      <>
        <div className="e42-filters">
          <TextField
            label={text.filters.actorLabel}
            placeholder={text.filters.actorPlaceholder}
            value={actorQuery}
            onChange={onActorQueryChange}
          />
          <SelectField
            label={text.filters.actionLabel}
            placeholder={text.filters.actionPlaceholder}
            options={actionOptions}
            value={actionFilter}
            onChange={onActionFilterChange}
          />
        </div>
        <DataTable
          aria-label={text.tableLabel}
          columns={columns}
          rows={entries}
          emptyState={<StateView kind="empty" {...text.empty} />}
        />
      </>
    );
  }

  return (
    <div className="e42-screen" data-state={state}>
      <PageHeader title={text.title} description={text.description} />
      {body}
    </div>
  );
}
