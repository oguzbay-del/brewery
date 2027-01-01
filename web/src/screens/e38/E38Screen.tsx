import type { ReactNode } from 'react';
import { DataTable, SelectField, StateView, type DataTableColumn } from '../../kit';
import './E38Screen.css';

export interface E38ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

/** Range text comes from the server. The client does not compute fit. */
export interface E38MetricRow {
  id: string;
  metric: string;
  bjcp: string;
  ba: string;
}

export interface E38ScreenProps {
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E38ScreenState;
  styleLabel: string;
  styleOptions: { label: string; value: string }[];
  styleId: string;
  onStyleChange: (styleId: string) => void;
  metricHeader: string;
  bjcpHeader: string;
  baHeader: string;
  tableLabel: string;
  rows: E38MetricRow[];
  emptyTitle: string;
}

/** The comparison part of the page. The route has the page heading. */
export function E38Screen(props: E38ScreenProps) {
  const { state } = props;
  const columns: DataTableColumn<E38MetricRow>[] = [
    { id: 'metric', header: props.metricHeader, isRowHeader: true, render: (row) => row.metric },
    { id: 'bjcp', header: props.bjcpHeader, numeric: true, render: (row) => row.bjcp },
    { id: 'ba', header: props.baHeader, numeric: true, render: (row) => row.ba },
  ];

  return (
    <div className="screen-e38">
      {props.description && <p>{props.description}</p>}
      {state ? (
        <StateView
          kind={state.kind === 'forbidden' ? 'error' : state.kind}
          title={state.title}
          description={state.description}
          action={state.action}
        />
      ) : (
        <>
          <SelectField
            label={props.styleLabel}
            options={props.styleOptions}
            value={props.styleId}
            onChange={props.onStyleChange}
          />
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
