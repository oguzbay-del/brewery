import { useState, type ReactNode } from 'react';
import { withUnit } from '../../i18n/numbers';
import {
  Button,
  Callout,
  DataTable,
  SelectField,
  StateView,
  StatusBadge,
  TextField,
} from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E21Screen.css';
import { Heading } from '../../kit/Elements/Elements';

export type E21ViewState = 'ready' | 'loading' | 'error' | 'permission';
export type E21ReleaseStatus = 'pending' | 'released' | 'held' | 'rejected';
export type E21LabResultStatus = 'pass' | 'fail' | 'pending';

export interface E21SpecRow {
  id: string;
  parameter: string;
  target: string;
  min: string;
  max: string;
  unit: string;
}

export interface E21LabRow {
  id: string;
  lot: string;
  parameter: string;
  value: string;
  unit: string;
  status: E21LabResultStatus;
  measuredOn: string;
}

export interface E21ReleaseRow {
  id: string;
  lot: string;
  product: string;
  status: E21ReleaseStatus;
  decidedOn: string;
}

export interface E21Text {
  title: string;
  description: string;
  loadingTitle: string;
  errorTitle: string;
  errorDescription: string;
  retryLabel: string;
  permissionTitle: string;
  permissionDescription: string;
  specTitle: string;
  specTableLabel: string;
  specEmptyTitle: string;
  specEmptyDescription: string;
  labTitle: string;
  labTableLabel: string;
  labEmptyTitle: string;
  labEmptyDescription: string;
  releaseTitle: string;
  releaseTableLabel: string;
  releaseEmptyTitle: string;
  releaseEmptyDescription: string;
  searchLabel: string;
  statusFilterLabel: string;
  statusFilterAll: string;
  releaseAction: string;
  holdAction: string;
  columns: {
    parameter: string;
    target: string;
    min: string;
    max: string;
    unit: string;
    lot: string;
    value: string;
    result: string;
    measuredOn: string;
    product: string;
    status: string;
    decidedOn: string;
    actions: string;
  };
  releaseStatus: Record<E21ReleaseStatus, string>;
  labStatus: Record<E21LabResultStatus, string>;
  blockedTitle?: string;
  blockedDescription?: string;
}

export interface E21ScreenProps {
  text: E21Text;
  state?: E21ViewState;
  specs?: E21SpecRow[];
  labResults?: E21LabRow[];
  releases?: E21ReleaseRow[];
  canDecide?: boolean;
  onRetry?: () => void;
  onRelease?: (releaseId: string) => void;
  onHold?: (releaseId: string) => void;
  /** Entry form of a laboratory result, shown under the results. */
  labForm?: ReactNode;
  /** Form of a target range, shown under the specification. */
  specForm?: ReactNode;
  /** Buttons of a specification row. Without it, the table has no actions column. */
  specActions?: (row: E21SpecRow) => ReactNode;
}

const releaseTone: Record<E21ReleaseStatus, StatusTone> = {
  pending: 'info',
  released: 'success',
  held: 'warning',
  rejected: 'error',
};
const labTone: Record<E21LabResultStatus, StatusTone> = {
  pass: 'success',
  fail: 'error',
  pending: 'neutral',
};

export function E21Screen({
  text,
  state = 'ready',
  specs = [],
  labResults = [],
  releases = [],
  canDecide = true,
  onRetry,
  onRelease,
  onHold,
  labForm,
  specForm,
  specActions,
}: E21ScreenProps) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const c = text.columns;

  const header = <PageHeader title={text.title} description={text.description} />;

  if (state === 'loading') {
    return (
      <div className="e21-screen" data-screen="E21">
        {header}
        <StateView kind="loading" title={text.loadingTitle} />
      </div>
    );
  }
  if (state === 'permission') {
    return (
      <div className="e21-screen" data-screen="E21">
        {header}
        <Callout tone="warning" title={text.permissionTitle}>
          {text.permissionDescription}
        </Callout>
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className="e21-screen" data-screen="E21">
        {header}
        <StateView
          kind="error"
          title={text.errorTitle}
          description={text.errorDescription}
          action={onRetry ? <Button onPress={onRetry}>{text.retryLabel}</Button> : undefined}
        />
      </div>
    );
  }

  const needle = query.trim().toLowerCase();
  const matches = (lot: string, extra: string) =>
    !needle || `${lot} ${extra}`.toLowerCase().includes(needle);
  const shownLab = labResults.filter(
    (r) => matches(r.lot, r.parameter) && (status === 'all' || r.status === status),
  );
  // Rows are re-created on each render so the table re-renders cells when `canDecide` changes.
  const shownReleases = releases
    .filter((r) => matches(r.lot, r.product) && (status === 'all' || r.status === status))
    .map((r) => ({ ...r }));

  const specColumns: DataTableColumn<E21SpecRow>[] = [
    { id: 'parameter', header: c.parameter, isRowHeader: true, render: (r) => r.parameter },
    { id: 'target', header: c.target, numeric: true, render: (r) => r.target },
    { id: 'min', header: c.min, numeric: true, render: (r) => r.min },
    { id: 'max', header: c.max, numeric: true, render: (r) => r.max },
    { id: 'unit', header: c.unit, render: (r) => r.unit },
    ...(specActions ? [{ id: 'actions', header: c.actions, render: specActions }] : []),
  ];
  const labColumns: DataTableColumn<E21LabRow>[] = [
    { id: 'lot', header: c.lot, isRowHeader: true, render: (r) => r.lot },
    { id: 'parameter', header: c.parameter, render: (r) => r.parameter },
    { id: 'value', header: c.value, numeric: true, render: (r) => withUnit(r.value, r.unit) },
    {
      id: 'result',
      header: c.result,
      render: (r) => <StatusBadge tone={labTone[r.status]} label={text.labStatus[r.status]} />,
    },
    { id: 'measuredOn', header: c.measuredOn, render: (r) => r.measuredOn },
  ];
  const releaseColumns: DataTableColumn<E21ReleaseRow>[] = [
    { id: 'lot', header: c.lot, isRowHeader: true, render: (r) => r.lot },
    { id: 'product', header: c.product, render: (r) => r.product },
    {
      id: 'status',
      header: c.status,
      render: (r) => (
        <StatusBadge tone={releaseTone[r.status]} label={text.releaseStatus[r.status]} />
      ),
    },
    { id: 'decidedOn', header: c.decidedOn, render: (r) => r.decidedOn },
    {
      id: 'actions',
      header: c.actions,
      render: (r) =>
        canDecide && r.status === 'pending' ? (
          <span className="e21-actions">
            <Button size="sm" variant="secondary" onPress={() => onRelease?.(r.id)}>
              {text.releaseAction}
            </Button>
            <Button size="sm" variant="secondary" onPress={() => onHold?.(r.id)}>
              {text.holdAction}
            </Button>
          </span>
        ) : null,
    },
  ];

  const empty = (title: string, description: string) => (
    <StateView kind="empty" title={title} description={description} />
  );
  const statusOptions = [
    { value: 'all', label: text.statusFilterAll },
    ...(Object.keys(text.releaseStatus) as E21ReleaseStatus[]).map((k) => ({
      value: k,
      label: text.releaseStatus[k],
    })),
    ...(Object.keys(text.labStatus) as E21LabResultStatus[])
      .filter((k) => !(k in text.releaseStatus))
      .map((k) => ({ value: k, label: text.labStatus[k] })),
  ];

  return (
    <div className="e21-screen" data-screen="E21">
      {header}
      {text.blockedTitle ? (
        <Callout tone="info" title={text.blockedTitle}>
          {text.blockedDescription}
        </Callout>
      ) : null}
      <div className="e21-filters">
        <TextField label={text.searchLabel} value={query} onChange={setQuery} />
        <SelectField
          label={text.statusFilterLabel}
          options={statusOptions}
          value={status}
          onChange={setStatus}
        />
      </div>
      <section className="e21-section" aria-labelledby="e21-spec">
        <Heading level={2} id="e21-spec">
          {text.specTitle}
        </Heading>
        <DataTable
          aria-label={text.specTableLabel}
          columns={specColumns}
          rows={specs.map((r) => ({ ...r }))}
          emptyState={empty(text.specEmptyTitle, text.specEmptyDescription)}
        />
        {specForm}
      </section>
      <section className="e21-section" aria-labelledby="e21-lab">
        <Heading level={2} id="e21-lab">
          {text.labTitle}
        </Heading>
        <DataTable
          aria-label={text.labTableLabel}
          columns={labColumns}
          rows={shownLab}
          emptyState={empty(text.labEmptyTitle, text.labEmptyDescription)}
        />
        {labForm}
      </section>
      <section className="e21-section" aria-labelledby="e21-release">
        <Heading level={2} id="e21-release">
          {text.releaseTitle}
        </Heading>
        <DataTable
          aria-label={text.releaseTableLabel}
          columns={releaseColumns}
          rows={shownReleases}
          emptyState={empty(text.releaseEmptyTitle, text.releaseEmptyDescription)}
        />
      </section>
    </div>
  );
}
