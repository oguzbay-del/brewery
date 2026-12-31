import { useState, type ReactNode } from 'react';
import { Button, Callout, DataTable, StateView, StatusBadge, TextField } from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E43Screen.css';
import { Form } from '../../kit/Elements/Elements';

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
  /** Resolution note of the record. */
  note?: string;
  /** Hold or decision of the record, already localized. */
  hold?: string;
  /** Date, already formatted. */
  date: string;
  /** The server lets the caller change the status of this record (for example an open deviation). */
  canResolve?: boolean;
  /** Label of the status action of this record. Default: `resolveAction`. */
  actionLabel?: string;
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
  /** Label of the status action of a record. The action is hidden when it is absent. */
  resolveAction?: string;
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
  /** The batch of the records. The container reads it from the route. */
  batchId?: string;
  state?: E43State;
  /** Hides the note form and the status action when false. */
  canWrite?: boolean;
  busy?: boolean;
  /** Message shown in an error callout above the table, already localized. */
  submitError?: string;
  /** The record that the note belongs to. A new value empties the note and moves focus to it. */
  noteFor?: string;
  /** Action of the page header, for example a new deviation. */
  headerAction?: ReactNode;
  /** Form in place of the note form. */
  panel?: ReactNode;
  onRetry?: () => void;
  /** Without it, the note form is hidden. Return false to keep the text after a failure. */
  onSubmitNote?: (note: string) => void | Promise<boolean>;
  /** Asks the server for a status change of one record. */
  onResolveDeviation?: (record: DeviationRecord) => void;
}

function NoteForm({
  text,
  busy,
  autoFocus,
  onSubmitNote,
}: {
  text: E43Text;
  busy: boolean;
  autoFocus: boolean;
  onSubmitNote: (note: string) => void | Promise<boolean>;
}) {
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = touched && note.trim() === '';

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setTouched(true);
    if (busy || note.trim() === '') return;
    if ((await onSubmitNote(note.trim())) === false) return;
    setNote('');
    setTouched(false);
  };

  return (
    <Form className="e43-form" onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        label={text.noteLabel}
        description={text.noteDescription}
        errorMessage={invalid ? text.noteErrorMessage : undefined}
        isInvalid={invalid}
        value={note}
        onChange={setNote}
        isDisabled={busy}
        autoFocus={autoFocus}
      />
      <Button type="submit" isDisabled={busy}>
        {text.saveAction}
      </Button>
    </Form>
  );
}

export function E43Screen({
  text,
  records,
  batchId,
  state = 'ready',
  canWrite = true,
  busy = false,
  submitError,
  noteFor,
  headerAction,
  panel,
  onRetry,
  onSubmitNote,
  onResolveDeviation,
}: E43ScreenProps) {
  const showResolveAction =
    canWrite && text.resolveAction !== undefined && onResolveDeviation !== undefined;

  const columns: DataTableColumn<DeviationRecord>[] = [
    {
      id: 'title',
      header: text.columnTitle,
      isRowHeader: true,
      render: (row) => (
        <>
          {row.title}
          {row.hold ? <p className="e43-note">{row.hold}</p> : null}
          {row.note ? <p className="e43-note">{row.note}</p> : null}
        </>
      ),
    },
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
      render: (row) => (
        <>
          <StatusBadge tone={row.statusTone} label={row.statusLabel} />
          {showResolveAction && row.canResolve ? (
            <Button variant="secondary" isDisabled={busy} onPress={() => onResolveDeviation?.(row)}>
              {row.actionLabel ?? text.resolveAction}
            </Button>
          ) : null}
        </>
      ),
    },
    { id: 'date', header: text.columnDate, numeric: true, render: (row) => row.date },
  ];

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
        <div data-scroll-region>
          <DataTable
            aria-label={text.tableLabel}
            columns={columns}
            rows={records}
            emptyState={
              <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
            }
          />
        </div>
        {panel}
        {canWrite && onSubmitNote && !panel ? (
          <NoteForm
            key={noteFor ?? ''}
            text={text}
            busy={busy}
            autoFocus={noteFor !== undefined}
            onSubmitNote={onSubmitNote}
          />
        ) : null}
      </>
    );
  }

  return (
    <section className="e43-screen" data-screen="E43" data-pane="pane-dvx" data-batch-id={batchId}>
      <PageHeader title={text.title} description={text.description} actions={headerAction} />
      {body}
    </section>
  );
}
