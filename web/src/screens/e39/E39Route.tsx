import { useEffect, useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { Button, Callout } from '../../kit';
import { createVesselTransfer, listVessels, type NewVesselTransfer } from './api';
import { E39Screen, type E39Request, type E39Vessel } from './E39Screen';
import { e39Text } from './text';

type Load = { kind: 'loading' | 'error' | 'forbidden' } | { kind: 'ready'; vessels: E39Vessel[] };
type Intent = { key: string; source: string; body: NewVesselTransfer };

async function listAll(workspaceId: string, signal: AbortSignal): Promise<E39Vessel[]> {
  const vessels = new Map<string, E39Vessel>();
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await listVessels(workspaceId, signal, cursor);
    if (signal.aborted) return [];
    for (const tank of page.items) {
      if (!tank.deleted_at)
        vessels.set(tank.id, { id: tank.id, label: tank.name ?? tank.code ?? tank.id });
    }
    cursor = page.next_cursor ?? undefined;
    if (cursor && seen.has(cursor)) throw new Error('Repeated vessel cursor');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return [...vessels.values()];
}

function definitive(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    ([400, 401, 403, 404, 412, 422].includes(error.status) ||
      (error.status === 409 && error.problem !== null && error.code !== 'idempotency_in_progress'))
  );
}

export function E39Route({ workspaceId }: { workspaceId: string }) {
  return <E39RouteContent key={workspaceId} workspaceId={workspaceId} />;
}

function E39RouteContent({ workspaceId }: { workspaceId: string }) {
  const text = e39Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [intent, setIntent] = useState<Intent>();
  const [notice, setNotice] = useState<string>();
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listAll(workspaceId, controller.signal)
      .then((vessels) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', vessels });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({
            kind: error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error',
          });
        }
      });
    return () => controller.abort();
  }, [workspaceId, attempt]);

  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );

  function refresh() {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }

  async function send(next: Intent) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setIntent(next);
    setSubmitting(true);
    setSucceeded(false);
    setNotice(undefined);
    try {
      await createVesselTransfer(workspaceId, next.source, next.body, {
        idempotencyKey: next.key,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setIntent(undefined);
      setSucceeded(true);
      refresh();
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      if (definitive(error)) {
        setIntent(undefined);
        const info = error.problem?.title?.trim();
        const fields = error.errors
          .map((field) => text.fieldErrors[field.code] ?? field.code)
          .filter(Boolean)
          .join(', ');
        setNotice([info, fields].filter(Boolean).join(' · ') || text.requestError);
      } else {
        setNotice(text.uncertain);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setSubmitting(false);
      }
    }
  }

  function submit(request: E39Request) {
    if (intent || active.current || load.kind !== 'ready') return;
    const [source] = request.sourceIds;
    const [target] = request.destinationIds;
    const volume = Number(request.volumeLiters.replace(',', '.'));
    if (
      request.mode === 'merge' ||
      request.sourceIds.length !== 1 ||
      request.destinationIds.length !== 1 ||
      !source ||
      !target ||
      source === target ||
      !Number.isFinite(volume) ||
      volume <= 0 ||
      ![source, target].every((id) => load.vessels.some((vessel) => vessel.id === id))
    ) {
      setNotice(text.requestError);
      return;
    }
    void send({
      key: newUuid(),
      source,
      body: {
        kind: request.mode,
        target_vessel_id: target,
        volume_l: volume,
        occurred_at: new Date().toISOString(),
        note: request.note.trim() || undefined,
      },
    });
  }

  return (
    <>
      {load.kind === 'ready' && <p>{text.limits}</p>}
      {notice && (
        <Callout tone="warning" title={notice}>
          {intent && !submitting && <Button onPress={() => void send(intent)}>{text.check}</Button>}
        </Callout>
      )}
      {succeeded && <Callout tone="success" title={text.successTitle} />}
      <E39Screen
        key={attempt}
        text={text}
        status={load.kind}
        vessels={load.kind === 'ready' ? load.vessels : []}
        apiAvailable
        liveTwoVesselContract
        locked={!!intent}
        submitting={submitting}
        onSubmit={submit}
        onRetry={refresh}
      />
    </>
  );
}
