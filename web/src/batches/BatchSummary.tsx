import { useState } from 'react';
import { StoredFiles } from '../files/StoredFiles';
import { formatNumber } from '../i18n/numbers';

import { ApiError } from '../api/errors';
import { TASTING_NOTE_MAX, updateTastingNote, type BatchSummaryData } from './api';
import { BatchSummaryActions } from './BatchSummaryActions';
import { ShareAction } from '../sharing/ShareAction';
import { batchStepName } from './stepNames';
import {
  batchSummaryLabels,
  type BatchSummaryBaseLabels,
  type BatchTastingNoteLabels,
} from './text';
import {
  DescList,
  Detail,
  HeaderCell,
  Heading,
  Label,
  PlainTable,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableRow,
  Term,
  TextArea,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

interface Props {
  summary: BatchSummaryData;
  strings: BatchSummaryBaseLabels;
  /** Missing: the summary is the whole page and has no close button. */
  onClose?: () => void;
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
  /** The batch comes from a share: only its own record is open, and a viewer cannot write. */
  viaShare?: boolean;
}

function numberValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? formatNumber(value) : '–';
}

function cellValue(value: number | null, fallback: string): string {
  return value === null ? fallback : formatNumber(value, { useGrouping: false });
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
  readOnly: boolean;
  labels: BatchTastingNoteLabels;
  onVersionChanged?: (version: number) => void;
}

function TastingNoteEditor({
  workspaceId,
  batchId,
  note,
  version,
  readOnly,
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
  const canEdit = !readOnly && workspaceId !== null && batchId !== null && currentVersion !== null;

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
      <Heading level={3}>{labels.tastingNote}</Heading>
      <p className="batches__note-value">
        {savedNote.length > 0 ? savedNote : labels.tastingNoteEmpty}
      </p>
      <Label htmlFor={fieldId}>{labels.tastingNoteField}</Label>
      <TextArea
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
      <Button
        variant="secondary"
        type="button"
        onClick={() => {
          void handleSave();
        }}
        isDisabled={!canEdit || saving}
      >
        {saving ? labels.tastingNoteSaving : labels.tastingNoteSave}
      </Button>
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
  viaShare = false,
}: Props) {
  const labels = batchSummaryLabels(strings);
  const [photoCount, setPhotoCount] = useState(0);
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
        <Heading level={2}>{labels.summary}</Heading>
        {/* Close stays the first button: it takes the focus when the summary opens. */}
        {onClose && (
          <Button variant="secondary" type="button" onClick={onClose}>
            {labels.close}
          </Button>
        )}
        <Button
          variant="secondary"
          type="button"
          onClick={() => {
            window.print();
          }}
        >
          {labels.print}
        </Button>
      </div>
      <DescList>
        <Term>{labels.plannedVolume}</Term>
        <Detail>{numberValue(summary.plan?.volume_l)}</Detail>
        <Term>{labels.actualVolume}</Term>
        <Detail>{numberValue(summary.actual?.volume_l)}</Detail>
        <Term>{labels.stepsDone}</Term>
        <Detail>
          {summary.steps ? `${summary.steps.done} / ${summary.steps.total}` : '0 / 0'}
        </Detail>
      </DescList>
      <PlainTable className="batches__summary-table">
        <TableCaption>{labels.planVersusActual}</TableCaption>
        <TableHead>
          <TableRow>
            <HeaderCell scope="col">{labels.stepColumn}</HeaderCell>
            <HeaderCell scope="col">{labels.plannedColumn}</HeaderCell>
            <HeaderCell scope="col">{labels.actualColumn}</HeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {steps.length === 0 ? (
            <TableRow>
              <TableCell colSpan={3}>{labels.noStepData}</TableCell>
            </TableRow>
          ) : (
            steps.map((step) => (
              <TableRow key={step.id}>
                <HeaderCell scope="row">{step.name}</HeaderCell>
                <TableCell>{cellValue(step.planned, '–')}</TableCell>
                <TableCell>{cellValue(step.actual, labels.notRecorded)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </PlainTable>
      <TastingNoteEditor
        key={noteKey}
        workspaceId={noteWorkspace}
        batchId={noteBatch}
        note={noteText}
        version={noteVersion}
        readOnly={viaShare && !canRecord}
        labels={labels}
        onVersionChanged={onVersionChanged}
      />
      {!viaShare &&
        noteWorkspace !== null &&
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
            onPhotoSaved={() => setPhotoCount((count) => count + 1)}
          />
        )}
      {!viaShare && noteWorkspace !== null && noteBatch !== null && (
        <StoredFiles
          // The list starts again after each new photo.
          key={`${noteBatch}|${photoCount}`}
          workspaceId={noteWorkspace}
          batchId={noteBatch}
          source="attachments"
          headingLevel={3}
        />
      )}
      {noteBatch !== null && <ShareAction key={noteBatch} kind="batch" id={noteBatch} />}
    </aside>
  );
}
