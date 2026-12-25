import { useState } from 'react';

import { ApiError } from '../api/errors';
import { TASTING_NOTE_MAX, updateTastingNote, type BatchSummaryData } from './api';
import { BatchSummaryActions } from './BatchSummaryActions';
import { batchStepName } from './stepNames';
import {
  batchSummaryLabels,
  type BatchSummaryBaseLabels,
  type BatchTastingNoteLabels,
} from './text';

interface Props {
  summary: BatchSummaryData;
  strings: BatchSummaryBaseLabels;
  onClose: () => void;
  /** The workspace identifier. The batch record in the summary is the default. */
  workspaceId?: string;
  /** The batch identifier. The batch record in the summary is the default. */
  batchId?: string;
  /** The batch version for `If-Match`. The batch record in the summary is the default. */
  version?: number;
  /** Gets the new batch version after a saved note, for the next `If-Match`. */
  onVersionChanged?: (version: number) => void;
  /** Permission `batch.record`. */
  canRecord?: boolean;
}

function numberValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '–';
}

function cellValue(value: number | null, fallback: string): string {
  return value === null ? fallback : String(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toBatchStepActuals(summary: BatchSummaryData) {
  return (summary.steps?.items ?? []).map((step, index) => ({
    id: typeof step.id === 'string' && step.id.length > 0 ? step.id : String(index),
    name: batchStepName(step) || `#${index + 1}`,
    planned: finiteNumber(step.planned_seconds),
    actual: finiteNumber(step.actual_seconds),
  }));
}

function readTastingNote(summary: BatchSummaryData): string {
  const note = summary.tasting_note ?? summary.batch?.tasting_note ?? null;
  return typeof note === 'string' ? note : '';
}

function readVersion(summary: BatchSummaryData): number | null {
  return finiteNumber(summary.batch?.version);
}

function tastingNoteErrorText(cause: unknown, labels: BatchTastingNoteLabels): string {
  const status = cause instanceof ApiError ? cause.status : null;
  if (status === 409) return labels.tastingNoteClosed;
  if (status === 412) return labels.tastingNoteStale;
  if (status === 403) return labels.tastingNoteForbidden;
  return labels.tastingNoteError;
}

interface TastingNoteEditorProps {
  workspaceId: string | null;
  batchId: string | null;
  note: string;
  version: number | null;
  labels: BatchTastingNoteLabels;
  onVersionChanged?: (version: number) => void;
}

function TastingNoteEditor({
  workspaceId,
  batchId,
  note,
  version,
  labels,
  onVersionChanged,
}: TastingNoteEditorProps) {
  const [savedNote, setSavedNote] = useState(note);
  const [draft, setDraft] = useState(note);
  const [currentVersion, setCurrentVersion] = useState(version);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fieldId = `tasting-note-${batchId ?? 'batch'}`;
  const canEdit = workspaceId !== null && batchId !== null && currentVersion !== null;

  async function handleSave() {
    if (workspaceId === null || batchId === null || currentVersion === null) {
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const response = await updateTastingNote(workspaceId, batchId, draft, currentVersion);
      const nextNote = typeof response.tasting_note === 'string' ? response.tasting_note : draft;
      setSavedNote(nextNote);
      setDraft(nextNote);
      if (typeof response.version === 'number' && Number.isFinite(response.version)) {
        setCurrentVersion(response.version);
        onVersionChanged?.(response.version);
      }
      setSaved(true);
    } catch (cause) {
      setError(tastingNoteErrorText(cause, labels));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="batches__note" aria-label={labels.tastingNote}>
      <h3>{labels.tastingNote}</h3>
      <p className="batches__note-value">
        {savedNote.length > 0 ? savedNote : labels.tastingNoteEmpty}
      </p>
      <label htmlFor={fieldId}>{labels.tastingNoteField}</label>
      <textarea
        id={fieldId}
        value={draft}
        rows={4}
        maxLength={TASTING_NOTE_MAX}
        disabled={!canEdit || saving}
        onChange={(event) => {
          setDraft(event.target.value);
          setSaved(false);
        }}
      />
      <button
        type="button"
        onClick={() => {
          void handleSave();
        }}
        disabled={!canEdit || saving}
      >
        {saving ? labels.tastingNoteSaving : labels.tastingNoteSave}
      </button>
      {canEdit ? null : <p className="batches__note-hint">{labels.tastingNoteReadOnly}</p>}
      {saved ? <p role="status">{labels.tastingNoteSaved}</p> : null}
      {error === null ? null : <p role="alert">{error}</p>}
    </section>
  );
}

export default function BatchSummary({
  summary,
  strings,
  onClose,
  workspaceId,
  batchId,
  version,
  onVersionChanged,
  canRecord = false,
}: Props) {
  const labels = batchSummaryLabels(strings);
  const steps = toBatchStepActuals(summary);
  const noteWorkspace = workspaceId ?? null;
  const noteBatch = batchId ?? summary.batch?.id ?? null;
  const noteVersion = version ?? readVersion(summary);
  const noteText = readTastingNote(summary);
  // The editor starts again with the server note when the note or the version changes.
  const noteKey = [noteWorkspace, noteBatch, noteVersion, noteText].join('|');

  return (
    <aside className="batches__summary" aria-label={labels.summary}>
      <div className="batches__summary-header">
        <h2>{labels.summary}</h2>
        {/* Close stays the first button: it takes the focus when the summary opens. */}
        <button type="button" onClick={onClose}>
          {labels.close}
        </button>
        <button
          type="button"
          onClick={() => {
            window.print();
          }}
        >
          {labels.print}
        </button>
      </div>
      <dl>
        <dt>{labels.plannedVolume}</dt>
        <dd>{numberValue(summary.plan?.volume_l)}</dd>
        <dt>{labels.actualVolume}</dt>
        <dd>{numberValue(summary.actual?.volume_l)}</dd>
        <dt>{labels.stepsDone}</dt>
        <dd>{summary.steps ? `${summary.steps.done} / ${summary.steps.total}` : '0 / 0'}</dd>
      </dl>
      <table className="batches__summary-table">
        <caption>{labels.planVersusActual}</caption>
        <thead>
          <tr>
            <th scope="col">{labels.stepColumn}</th>
            <th scope="col">{labels.plannedColumn}</th>
            <th scope="col">{labels.actualColumn}</th>
          </tr>
        </thead>
        <tbody>
          {steps.length === 0 ? (
            <tr>
              <td colSpan={3}>{labels.noStepData}</td>
            </tr>
          ) : (
            steps.map((step) => (
              <tr key={step.id}>
                <th scope="row">{step.name}</th>
                <td>{cellValue(step.planned, '–')}</td>
                <td>{cellValue(step.actual, labels.notRecorded)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <TastingNoteEditor
        key={noteKey}
        workspaceId={noteWorkspace}
        batchId={noteBatch}
        note={noteText}
        version={noteVersion}
        labels={labels}
        onVersionChanged={onVersionChanged}
      />
      {noteWorkspace !== null &&
        noteBatch !== null &&
        summary.batch?.recipe_id &&
        summary.batch.recipe_version_id && (
          <BatchSummaryActions
            key={noteBatch}
            workspaceId={noteWorkspace}
            batch={{
              id: noteBatch,
              code: summary.batch.code,
              recipeId: summary.batch.recipe_id,
              recipeVersionId: summary.batch.recipe_version_id,
            }}
            canRecord={canRecord}
          />
        )}
    </aside>
  );
}
