import { useEffect, useRef, useState } from 'react';
import { newUuid } from '../api/client';
import { ApiError } from '../api/errors';
import { Button, Callout, Dialog, SelectField, TextField } from '../kit';
import { useModuleAccess } from '../modules/ModulesProvider';
import { getTanksNow, placeBatch, type TankTour } from './tankPlacementApi';
import { tankPlacementText, type TankPlacementText } from './tankPlacementText';
import './TankPlacement.css';
import { Form } from '../kit/Elements/Elements';

interface Props {
  workspaceId: string;
  batchId: string;
  stage: string;
  /** Permission `batch.record`. */
  canRecord: boolean;
}

/** The first placement of a batch in a tank. It shows only for an open batch without a tank. */
export default function TankPlacement({ workspaceId, batchId, stage, canRecord }: Props) {
  // Tanks belong to the production module.
  const access = useModuleAccess('production');
  if (!canRecord || access !== 'on' || stage === 'completed' || stage === 'cancelled') return null;
  return <Placement key={batchId} workspaceId={workspaceId} batchId={batchId} />;
}

type Load =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'hidden' } | { kind: 'ready'; tour: TankTour };

function Placement({ workspaceId, batchId }: { workspaceId: string; batchId: string }) {
  const text = tankPlacementText();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [placedIn, setPlacedIn] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getTanksNow(workspaceId, controller.signal).then(
      (tour) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', tour });
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          const forbidden = cause instanceof ApiError && cause.status === 403;
          setLoad({ kind: forbidden ? 'hidden' : 'error' });
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  if (load.kind === 'hidden') return null;
  if (placedIn !== null) {
    return (
      <div className="tank-placement">
        <Callout tone="success" title={text.placed(placedIn)} />
      </div>
    );
  }
  if (load.kind === 'loading') return <p role="status">{text.loading}</p>;
  if (load.kind === 'error') {
    return (
      <div className="tank-placement">
        <Callout tone="error" title={text.loadError}>
          <Button
            variant="secondary"
            onPress={() => {
              setLoad({ kind: 'loading' });
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </Button>
        </Callout>
      </div>
    );
  }
  if (load.tour.items.some((item) => item.batch_id === batchId)) return null;

  const empty = load.tour.items.filter((item) => !item.batch_id);
  return (
    <section className="tank-placement" aria-label={text.title}>
      {empty.length === 0 ? (
        <p>{text.noEmptyTank}</p>
      ) : (
        <Button variant="secondary" onPress={() => setOpen(true)}>
          {text.open}
        </Button>
      )}
      <Dialog title={text.open} closeLabel={text.cancel} isOpen={open} onOpenChange={setOpen}>
        <PlacementForm
          text={text}
          workspaceId={workspaceId}
          batchId={batchId}
          tanks={empty.map((item) => ({ value: item.vessel_id, label: item.vessel_name }))}
          onRefused={() => setAttempt((value) => value + 1)}
          onPlaced={(name) => {
            setOpen(false);
            setPlacedIn(name);
          }}
        />
      </Dialog>
    </section>
  );
}

/** `YYYY-MM-DDTHH:mm` in local time, the value of a `datetime-local` input. */
function localNow(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function errorText(cause: unknown, text: TankPlacementText): string {
  if (!(cause instanceof ApiError)) return text.error;
  if (cause.status === 403) return text.forbidden;
  const known = cause.errors.map((issue) => text.errors[issue.code]).filter(Boolean);
  return known.join(' ') || text.error;
}

function PlacementForm({
  text,
  workspaceId,
  batchId,
  tanks,
  onRefused,
  onPlaced,
}: {
  text: TankPlacementText;
  workspaceId: string;
  batchId: string;
  tanks: { value: string; label: string }[];
  /** The server refused the placement: the tank list can be old. */
  onRefused: () => void;
  onPlaced: (tankName: string) => void;
}) {
  const [chosen, setTank] = useState<string | null>(null);
  // A tank that is no longer empty leaves the list.
  const tank = tanks.some((item) => item.value === chosen) ? chosen : null;
  const [volume, setVolume] = useState('');
  const [time, setTime] = useState(localNow);
  const [attempted, setAttempted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same request keeps its key until the server gives a clear answer.
  const request = useRef<{ signature: string; key: string } | null>(null);
  const busy = useRef(false);

  const liters = Number(volume.trim().replace(',', '.'));
  const volumeValid = /^\d+([.,]\d+)?$/.test(volume.trim()) && liters > 0;
  const occurred = new Date(time);
  const timeValid = !Number.isNaN(occurred.getTime());

  async function submit() {
    setAttempted(true);
    if (busy.current || tank === null || !volumeValid || !timeValid) return;
    const body = { batch_id: batchId, volume_l: liters, occurred_at: occurred.toISOString() };
    const signature = JSON.stringify([tank, body]);
    if (request.current?.signature !== signature) {
      request.current = { signature, key: newUuid() };
    }
    busy.current = true;
    setPending(true);
    setError(null);
    const name = tanks.find((item) => item.value === tank)?.label ?? tank;
    try {
      await placeBatch(workspaceId, tank, body, request.current.key);
      onPlaced(name);
    } catch (cause) {
      if (
        cause instanceof ApiError &&
        cause.errors.some((issue) => issue.code === 'work_already_committed')
      ) {
        onPlaced(name);
        return;
      }
      if (
        cause instanceof ApiError &&
        cause.status < 500 &&
        cause.code !== 'idempotency_in_progress'
      ) {
        request.current = null;
      }
      setError(errorText(cause, text));
      if (cause instanceof ApiError && cause.status === 409) onRefused();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Form
      className="tank-placement__form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <SelectField
        label={text.tank}
        placeholder={text.choose}
        value={tank}
        onChange={setTank}
        options={tanks}
        isDisabled={pending}
      />
      <TextField
        label={text.volume}
        value={volume}
        onChange={setVolume}
        inputMode="decimal"
        isDisabled={pending}
        isInvalid={attempted && !volumeValid}
        errorMessage={text.volumeError}
      />
      <TextField
        label={text.time}
        type="datetime-local"
        value={time}
        onChange={setTime}
        isDisabled={pending}
        isInvalid={attempted && !timeValid}
        errorMessage={text.timeError}
      />
      <p>{text.pastNote}</p>
      {error !== null && <p role="alert">{error}</p>}
      <Button type="submit" isDisabled={pending || tank === null}>
        {pending ? text.submitting : text.submit}
      </Button>
    </Form>
  );
}
