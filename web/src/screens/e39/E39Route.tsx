import { useEffect, useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { Button, Callout } from '../../kit';
import { createVesselTransfer, listVessels, type NewVesselTransfer } from './api';
import { E39Screen, type E39Request, type E39Vessel } from './E39Screen';
import { e39Text } from './text';

type Load = { kind: 'loading' | 'error' | 'forbidden' } | { kind: 'ready'; vessels: E39Vessel[] };
type Intent = { key: string; source: string; body: NewVesselTransfer; startedAt: number };

// Retain unresolved writes across SPA route/workspace navigation without persisting transfer notes
// to browser storage. A different signed-in actor never receives another actor's pending form.
const unresolved = new Map<string, Intent>();
const POST_TIMEOUT_MS = 30_000;
// The server expires idempotency keys after 24 h. Stop resending well before that window ends.
const REPLAY_LIMIT_MS = 23 * 60 * 60 * 1_000;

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

export interface E39RouteProps {
  workspaceId: string;
  /** Authenticated user ID from the app session. */
  actorId: string;
}

export function E39Route({ workspaceId, actorId }: E39RouteProps) {
  const scope = JSON.stringify([actorId, workspaceId]);
  return <E39RouteContent key={scope} workspaceId={workspaceId} scope={scope} />;
}

function E39RouteContent({ workspaceId, scope }: { workspaceId: string; scope: string }) {
  const text = e39Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [intent, setIntent] = useState<Intent | undefined>(() => unresolved.get(scope));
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
    if (active.current || (unresolved.has(scope) && unresolved.get(scope)?.key !== next.key))
      return;
    if (Date.now() - next.startedAt >= REPLAY_LIMIT_MS) {
      setNotice(text.expired);
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    unresolved.set(scope, next);
    setIntent(next);
    setSubmitting(true);
    setSucceeded(false);
    setNotice(undefined);
    const timeout = setTimeout(() => {
      active.current = null;
      controller.abort();
      setNotice(text.uncertain);
      setSubmitting(false);
    }, POST_TIMEOUT_MS);
    controller.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
    function acknowledge() {
      unresolved.delete(scope);
      setIntent(undefined);
      setSucceeded(true);
      refresh();
    }
    try {
      await createVesselTransfer(workspaceId, next.source, next.body, {
        idempotencyKey: next.key,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      acknowledge();
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.errors.some(
          (issue) => issue.field === 'Idempotency-Key' && issue.code === 'work_already_committed',
        )
      ) {
        acknowledge();
      } else if (definitive(error)) {
        unresolved.delete(scope);
        setIntent(undefined);
        const info = error.problem?.title?.trim();
        const known = error.errors.map((field) => text.fieldErrors[field.code]).filter(Boolean);
        const fields = error.errors.map((field) => field.code).join(', ');
        // A known field code gets a sentence in the interface language. The server title is
        // English, so it shows only when no code is known.
        setNotice(
          known.join(' ') || [info, fields].filter(Boolean).join(' · ') || text.requestError,
        );
      } else {
        setNotice(text.uncertain);
      }
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setSubmitting(false);
      }
    }
  }

  function submit(request: E39Request) {
    if (intent || active.current || load.kind !== 'ready') return;
    const retained = unresolved.get(scope);
    if (retained) {
      setIntent(retained);
      return;
    }
    const [source] = request.sourceIds;
    const [target] = request.destinationIds;
    const volume = Number(request.volumeLiters.replace(',', '.'));
    const lossText = request.lossLiters.trim();
    const loss = lossText === '' ? undefined : Number(lossText.replace(',', '.'));
    if (
      request.sourceIds.length !== 1 ||
      request.destinationIds.length !== 1 ||
      !source ||
      !target ||
      source === target ||
      !Number.isFinite(volume) ||
      volume <= 0 ||
      (loss !== undefined && (!Number.isFinite(loss) || loss < 0 || loss > volume)) ||
      ![source, target].every((id) => load.vessels.some((vessel) => vessel.id === id))
    ) {
      setNotice(text.requestError);
      return;
    }
    void send({
      key: newUuid(),
      source,
      startedAt: Date.now(),
      body: {
        kind: request.mode,
        target_vessel_id: target,
        volume_l: volume,
        occurred_at: new Date().toISOString(),
        note: request.note.trim() || undefined,
        ...(loss === undefined ? {} : { loss_l: loss }),
      },
    });
  }

  const expired = intent !== undefined && notice === text.expired;
  const message = notice ?? (intent && !submitting ? text.uncertain : undefined);
  return (
    <>
      {load.kind === 'ready' && <p>{text.limits}</p>}
      {message && (
        <Callout tone="warning" title={message}>
          {intent &&
            !submitting &&
            (expired ? (
              <Button
                variant="secondary"
                onPress={() => {
                  unresolved.delete(scope);
                  setIntent(undefined);
                  setNotice(undefined);
                  refresh();
                }}
              >
                {text.acknowledgeExpired}
              </Button>
            ) : (
              <Button variant="secondary" onPress={() => void send(intent)}>
                {text.check}
              </Button>
            ))}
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
