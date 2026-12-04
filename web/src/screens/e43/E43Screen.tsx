import { useState } from 'react';
import { Button, Callout, DataTable, StateView, StatusBadge, TextField } from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E43Screen.css';

export interface DeviationRecord {
  id: string;
  /** Deviation title or short description. */
  title: string;
  /** Source of the deviation, already localized (for example a batch or step). */
  source: string;
  /** Deviation size, already formatted. */
  magnitude: string;
  /** Status label, already localized. */
  statusLabel: string;
  statusTone: StatusTone;
  /** Date, already formatted. */
  date: string;
}

export interface E43Text {
  title: string;
  description: string;
  tableLabel: string;
  columnTitle: string;
  columnSource: string;
  columnMagnitude: string;
  columnStatus: string;
  columnDate: string;
  noteLabel: string;
  noteDescription?: string;
  noteErrorMessage?: string;
  saveAction: string;
  loadingTitle: string;
  emptyTitle: string;
  emptyDescription?: string;
  errorTitle: string;
  errorDescription?: string;
  retryAction: string;
  permissionTitle: string;
  permissionDescription?: string;
}

export type E43State = 'ready' | 'loading' | 'error' | 'permission';

export interface E43ScreenProps {
  text: E43Text;
  records: DeviationRecord[];
  state?: E43State;
  /** Hides the note form when false. */
  canWrite?: boolean;
  busy?: boolean;
  /** Message shown in an error callout above the table, already localized. */
  submitError?: string;
  onRetry?: () => void;
  onSubmitNote?: (note: string) => void;
}

export function E43Screen({
  text,
  records,
  state = 'ready',
  canWrite = true,
  busy = false,
  submitError,
  onRetry,
  onSubmitNote,
}: E43ScreenProps) {
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = touched && note.trim() === '';

  const columns: DataTableColumn<DeviationRecord>[] = [
    { id: 'title', header: text.columnTitle, isRowHeader: true, render: (row) => row.title },
    { id: 'source', header: text.columnSource, render: (row) => row.source },
    {
      id: 'magnitude',
      header: text.columnMagnitude,
      numeric: true,
      render: (row) => row.magnitude,
    },
    {
      id: 'status',
      header: text.columnStatus,
      render: (row) => <StatusBadge tone={row.statusTone} label={row.statusLabel} />,
    },
    { id: 'date', header: text.columnDate, numeric: true, render: (row) => row.date },
  ];

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setTouched(true);
    if (busy || note.trim() === '') return;
    onSubmitNote?.(note.trim());
    setNote('');
    setTouched(false);
  };

  let body;
  if (state === 'loading') {
    body = <StateView kind="loading" title={text.loadingTitle} />;
  } else if (state === 'permission') {
    body = (
      <StateView
        kind="error"
        title={text.permissionTitle}
        description={text.permissionDescription}
      />
    );
  } else if (state === 'error') {
    body = (
      <StateView
        kind="error"
        title={text.errorTitle}
        description={text.errorDescription}
        action={
          onRetry ? (
            <Button variant="secondary" onPress={onRetry}>
              {text.retryAction}
            </Button>
          ) : undefined
        }
      />
    );
  } else {
    body = (
      <>
        {submitError ? <Callout tone="error" title={submitError} /> : null}
        <DataTable
          aria-label={text.tableLabel}
          columns={columns}
          rows={records}
          emptyState={
            <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
          }
        />
        {canWrite ? (
          <form className="e43-form" onSubmit={submit} noValidate>
            <TextField
              label={text.noteLabel}
              description={text.noteDescription}
              errorMessage={invalid ? text.noteErrorMessage : undefined}
              isInvalid={invalid}
              value={note}
              onChange={setNote}
              isDisabled={busy}
            />
            <Button type="submit" isDisabled={busy}>
              {text.saveAction}
            </Button>
          </form>
        ) : null}
      </>
    );
  }

  return (
    <section className="e43-screen" data-screen="E43" data-pane="pane-dvx">
      <PageHeader title={text.title} description={text.description} />
      {body}
    </section>
  );
}
