import type { ReactNode } from 'react';
import { DataTable, StateView, StatusBadge, SummaryCard, type DataTableColumn } from '../../kit';
import './E18Screen.css';
import { Heading } from '../../kit/Elements/Elements';

export interface E18ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E18DiffRow {
  id: string;
  field: string;
  left: string;
  right: string;
  changed: boolean;
}

export interface E18ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E18ScreenState;
  leftTitle: string;
  rightTitle: string;
  fieldHeader: string;
  changedLabel: string;
  unchangedLabel: string;
  tableLabel: string;
  changedCountLabel: string;
  rows: E18DiffRow[];
  /** Shown inside the table when `rows` is empty. */
  emptyTitle: string;
}

export function E18Screen(props: E18ScreenProps) {
  const { state, rows } = props;
  const columns: DataTableColumn<E18DiffRow>[] = [
    { id: 'field', header: props.fieldHeader, isRowHeader: true, render: (row) => row.field },
    { id: 'left', header: props.leftTitle, render: (row) => row.left },
    { id: 'right', header: props.rightTitle, render: (row) => row.right },
    {
      id: 'status',
      header: '',
      render: (row) => (
        <StatusBadge
          tone={row.changed ? 'warning' : 'neutral'}
          label={row.changed ? props.changedLabel : props.unchangedLabel}
        />
      ),
    },
  ];

  return (
    <div className="screen-e18">
      <header className="screen-e18__header">
        <Heading level={1}>{props.title}</Heading>
        {props.description && <p>{props.description}</p>}
      </header>
      {state ? (
        <StateView
          kind={state.kind === 'forbidden' ? 'error' : state.kind}
          title={state.title}
          description={state.description}
          action={state.action}
        />
      ) : (
        <>
          <SummaryCard
            label={props.changedCountLabel}
            value={String(rows.filter((row) => row.changed).length)}
          />
          <DataTable
            aria-label={props.tableLabel}
            columns={columns}
            rows={rows}
            emptyState={<StateView kind="empty" title={props.emptyTitle} />}
          />
        </>
      )}
    </div>
  );
}
