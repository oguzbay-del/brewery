import { useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { Dialog } from '../kit';
import { getBatch, transitionBatch, type Batch, type BatchStage } from './api';
import { stageActionText, type StageActionText } from './text';
import './batches.css';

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

  if (!canRecord) return null;

  const next = NEXT_STAGE[batch.stage];
  const open = batch.stage !== 'completed' && batch.stage !== 'cancelled';

  async function move(toStage: BatchStage) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      onChanged(await transitionBatch(workspaceId, batch.id, toStage, batch.version));
    } catch (cause) {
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

  return (
    <section className="batches__stage" aria-label={text.title}>
      <h2>{text.title}</h2>
      <p aria-live="polite">{text.current(stageName)}</p>
      {open && (
        <div className="batches__stage-actions">
          {next && (
            <button type="button" aria-disabled={pending} onClick={() => void move(next)}>
              {text.next[batch.stage]}
            </button>
          )}
          <button type="button" aria-disabled={pending} onClick={() => setConfirming(true)}>
            {text.cancel}
          </button>
        </div>
      )}
      {error !== null && <p role="alert">{error}</p>}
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
