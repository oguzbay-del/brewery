import { useId, useRef, useState, type FormEvent } from 'react';
import { newUuid } from '../api/client';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { Dialog } from '../kit';
import { parseAmount } from './amounts';
import { getBatch, transitionBatch, type Batch } from './api';
import { createMeasurements, type NewMeasurement } from './fermentation/api';
import { handoffText, type HandoffText } from './text';
import './batches.css';
import { Form, Input, Label } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

interface Props {
  workspaceId: string;
  batchId: string;
  stage: string;
  onMoved: (batch: Batch) => void;
}

/** A gravity has no thousands group, so both decimal separators are safe. */
function parseGravity(value: string): number | null {
  const match = /^\d([.,]\d+)?$/.exec(value.trim());
  return match ? Number(value.trim().replace(',', '.')) : null;
}

function reading(kind: 'sg' | 'volume_l', value: number, measuredAt: string): NewMeasurement {
  return { id: newUuid(), kind, value, measured_at: measuredAt, source: 'manual' };
}

function failureText(cause: unknown, fallback: string, text: HandoffText): string {
  const status = cause instanceof ApiError ? cause.status : null;
  if (status === 403) return text.forbidden;
  if (status === 400 || status === 422) return text.rejected;
  return fallback;
}

/** Moves the batch to fermentation. A batch that is still `planned` starts the brew day first. */
async function moveToFermentation(workspaceId: string, batchId: string): Promise<Batch> {
  let batch = await getBatch(workspaceId, batchId);
  if (batch.stage === 'planned') {
    batch = await transitionBatch(workspaceId, batchId, 'brewing', batch.version);
  }
  if (batch.stage !== 'brewing') return batch;
  return transitionBatch(workspaceId, batchId, 'fermenting', batch.version);
}

export default function FermentationHandoffSheet({ workspaceId, batchId, stage, onMoved }: Props) {
  const text = handoffText();
  const ogId = useId();
  const volumeId = useId();
  const [isOpen, setOpen] = useState(false);
  const [og, setOg] = useState('');
  const [volume, setVolume] = useState('');
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [moved, setMoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  // A repeat with the same values sends the same IDs, so the server stores them once.
  const sent = useRef<{ key: string; items: NewMeasurement[] } | null>(null);

  if (moved) return <p role="status">{text.moved}</p>;
  if (stage !== 'planned' && stage !== 'brewing') return null;

  function readings(): NewMeasurement[] | null {
    const gravity = parseGravity(og);
    if (gravity === null) {
      setError(text.invalidOg);
      return null;
    }
    const litres = parseAmount(volume, resolveLocale());
    if (litres === null || litres <= 0) {
      setError(text.invalidVolume);
      return null;
    }
    const key = `${gravity}|${litres}`;
    if (sent.current?.key !== key) {
      const now = new Date().toISOString();
      sent.current = {
        key,
        items: [reading('sg', gravity, now), reading('volume_l', litres, now)],
      };
    }
    return sent.current.items;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setError(null);
    const items = saved ? [] : readings();
    if (items === null) return;
    busy.current = true;
    setPending(true);
    let stored = saved;
    try {
      if (!stored) {
        await createMeasurements(workspaceId, batchId, items);
        stored = true;
        setSaved(true);
      }
      const batch = await moveToFermentation(workspaceId, batchId);
      setOpen(false);
      setMoved(batch.stage === 'fermenting');
      onMoved(batch);
    } catch (cause) {
      setError(failureText(cause, stored ? text.moveError : text.readingsError, text));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <div className="batches__handoff">
      <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
        {text.open}
      </Button>
      <Dialog title={text.title} closeLabel={text.cancel} isOpen={isOpen} onOpenChange={setOpen}>
        <Form className="batches__handoff-form" noValidate onSubmit={(event) => void save(event)}>
          <Label htmlFor={ogId}>{text.og}</Label>
          <Input
            id={ogId}
            inputMode="decimal"
            value={og}
            readOnly={saved || pending}
            onChange={(event) => setOg(event.target.value)}
          />
          <Label htmlFor={volumeId}>{text.volume}</Label>
          <Input
            id={volumeId}
            inputMode="decimal"
            value={volume}
            readOnly={saved || pending}
            onChange={(event) => setVolume(event.target.value)}
          />
          {saved && <p role="status">{text.readingsSaved}</p>}
          {pending && <p role="status">{text.saving}</p>}
          {error !== null && <p role="alert">{error}</p>}
          <Button variant="primary" type="submit" aria-disabled={pending}>
            {text.save}
          </Button>
        </Form>
      </Dialog>
    </div>
  );
}
