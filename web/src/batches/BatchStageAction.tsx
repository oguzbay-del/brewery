import { useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { Dialog } from '../kit';
import { getBatch, transitionBatch, type Batch, type BatchStage } from './api';
import { findEmptiedOffer } from './emptiedAt';
import EmptiedDialog from './EmptiedDialog';
import { stageActionText, type StageActionText } from './text';
import './batches.css';
import { batchDeviationsHash } from '../shell/screenLinks';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

/** The stage order of `next_stage` on the server. The server refuses any other move. */
const NEXT_STAGE: Partial<Record<BatchStage, BatchStage>> = {
  planned: 'brewing',
  brewing: 'fermenting',
  fermenting: 'conditioning',
  conditioning: 'packaging',
  packaging: 'completed',
};

interface Props {
  workspaceId: string;
  batch: Batch;
  /** The current stage in the interface language. */
  stageName: string;
  canRecord: boolean;
  onChanged: (batch: Batch) => void;
}

function errorText(cause: unknown, text: StageActionText): string {
  const status = cause instanceof ApiError ? cause.status : null;
  if (status === 403) return text.forbidden;
  if (status === 409) return text.invalid;
  if (status === 412) return text.stale;
  return text.error;
}

/** `datetime-local` value of a server time, in local time, cut to the minute. */
function localInput(iso: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** The server message of a rejected `emptied_at`, or null for another error. */
function emptiedErrorText(cause: unknown, text: StageActionText): string | null {
  const issue =
    cause instanceof ApiError ? cause.errors.find((item) => item.field === '/emptied_at') : null;
  if (!issue) return null;
  if (issue.code === 'in_future') return text.emptiedInFuture;
  if (issue.code === 'before_occupancy_start') return text.emptiedBeforeStart;
  return text.emptiedRejected;
}

export default function BatchStageAction({
  workspaceId,
  batch,
  stageName,
  canRecord,
  onChanged,
}: Props) {
  const text = stageActionText();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** The time field of the completion dialog; null while the dialog is closed. */
  const [emptied, setEmptied] = useState<string | null>(null);
  const [emptiedError, setEmptiedError] = useState<string | null>(null);

  if (!canRecord) return null;

  const next = NEXT_STAGE[batch.stage];
  const open = batch.stage !== 'completed' && batch.stage !== 'cancelled';

  async function move(toStage: BatchStage, emptiedAt?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    setEmptiedError(null);
    try {
      // No time argument at all without a time: the body then has no `emptied_at`.
      const time: [string?] = emptiedAt ? [emptiedAt] : [];
      onChanged(await transitionBatch(workspaceId, batch.id, toStage, batch.version, ...time));
      setEmptied(null);
    } catch (cause) {
      const fieldError = emptiedErrorText(cause, text);
      if (fieldError !== null) {
        setEmptiedError(fieldError);
        return;
      }
      // A changed batch closes the dialog: the user checks the new state first.
      if (cause instanceof ApiError && (cause.status === 409 || cause.status === 412)) {
        setEmptied(null);
      }
      setError(errorText(cause, text));
      if (cause instanceof ApiError && (cause.status === 409 || cause.status === 412)) {
        // If this read also fails, the message stays and the next try gets the same answer.
        await getBatch(workspaceId, batch.id).then(onChanged, () => undefined);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  /** Completion asks for the tank time only when a cleaning record gives one. */
  async function complete() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    // Without the reads there is no time to offer; the completion itself stays possible.
    const offer = await findEmptiedOffer(workspaceId, batch.id).catch(() => null);
    busy.current = false;
    setPending(false);
    if (offer === null) {
      await move('completed');
      return;
    }
    setEmptiedError(null);
    setEmptied(localInput(offer));
  }

  function submitEmptied() {
    void move('completed', emptied ? new Date(emptied).toISOString() : undefined);
  }

  return (
    <section className="batches__stage" aria-label={text.title}>
      <Heading level={2}>{text.title}</Heading>
      <p aria-live="polite">{text.current(stageName)}</p>
      {batch.on_hold && (
        <p>
          <strong>{text.onHold}</strong>. {text.onHoldHint}{' '}
          <TextLink href={batchDeviationsHash(batch.id)}>{text.onHoldLink}</TextLink>
        </p>
      )}
      {open && !batch.on_hold && (
        <div className="batches__stage-actions">
          {next && (
            <Button
              variant="secondary"
              type="button"
              aria-disabled={pending}
              onClick={() => void (next === 'completed' ? complete() : move(next))}
            >
              {text.next[batch.stage]}
            </Button>
          )}
          <Button
            variant="secondary"
            type="button"
            aria-disabled={pending}
            onClick={() => setConfirming(true)}
          >
            {text.cancel}
          </Button>
        </div>
      )}
      {error !== null && emptied === null && <p role="alert">{error}</p>}
      {emptied !== null && (
        <EmptiedDialog
          text={text}
          value={emptied}
          fieldError={emptiedError}
          error={error}
          pending={pending}
          onChange={setEmptied}
          onSubmit={submitEmptied}
          onClose={() => setEmptied(null)}
        />
      )}
      <Dialog
        variant="confirmation"
        title={text.confirmTitle}
        cancelLabel={text.keep}
        confirmLabel={text.confirm}
        onConfirm={() => void move('cancelled')}
        isOpen={confirming}
        onOpenChange={setConfirming}
      >
        <p>{text.confirmBody}</p>
      </Dialog>
    </section>
  );
}
