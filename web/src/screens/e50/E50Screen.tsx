import type { ReactNode } from 'react';
import {
  DataTable,
  SearchField,
  StateView,
  StatusBadge,
  SummaryCard,
  type DataTableColumn,
} from '../../kit';
import './E50Screen.css';
import { Heading } from '../../kit/Elements/Elements';

export interface E50ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E50TraceRow {
  id: string;
  direction: { label: string; tone: 'info' | 'success' | 'neutral' };
  reference: string;
  quantity: string;
  date: string;
}

/** No lot trace report API exists yet. The data comes from props only. */
export interface E50ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E50ScreenState;
  lotSearchLabel: string;
  clearLabel: string;
  lotQuery: string;
  onLotQueryChange: (query: string) => void;
  onLotSearch: (query: string) => void;
  lotSummary?: { label: string; value: string; description?: string };
  tableLabel: string;
  directionHeader: string;
  referenceHeader: string;
  quantityHeader: string;
  dateHeader: string;
  rows: E50TraceRow[];
  emptyTitle: string;
}

export function E50Screen(props: E50ScreenProps) {
  const { state } = props;
  const columns: DataTableColumn<E50TraceRow>[] = [
    {
      id: 'direction',
      header: props.directionHeader,
      render: (row) => <StatusBadge tone={row.direction.tone} label={row.direction.label} />,
    },
    {
      id: 'reference',
      header: props.referenceHeader,
      isRowHeader: true,
      render: (row) => row.reference,
    },
    { id: 'quantity', header: props.quantityHeader, numeric: true, render: (row) => row.quantity },
    { id: 'date', header: props.dateHeader, render: (row) => row.date },
  ];

  return (
    <div className="screen-e50">
      <header className="screen-e50__header">
        <Heading level={1}>{props.title}</Heading>
        {props.description && <p>{props.description}</p>}
      </header>
      <SearchField
        label={props.lotSearchLabel}
        clearLabel={props.clearLabel}
        value={props.lotQuery}
        onChange={props.onLotQueryChange}
        onSubmit={props.onLotSearch}
      />
      {state ? (
        <StateView
          kind={state.kind === 'forbidden' ? 'error' : state.kind}
          title={state.title}
          description={state.description}
          action={state.action}
        />
      ) : (
        <>
          {props.lotSummary && <SummaryCard {...props.lotSummary} />}
          <DataTable
            aria-label={props.tableLabel}
            columns={columns}
            rows={props.rows}
            emptyState={<StateView kind="empty" title={props.emptyTitle} />}
          />
        </>
      )}
    </div>
  );
}
