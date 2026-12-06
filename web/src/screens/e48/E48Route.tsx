import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E48Screen, type E48ScreenState } from './E48Screen';
import {
  cancelAccountDeletion,
  getAccountDeletion,
  requestAccountDeletion,
  runStepUp,
  type AccountDeletionView,
} from './api';
import { e48Locale, e48Text } from './text';

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; view: AccountDeletionView | null }
  | { kind: 'failed'; status: number | null };

type Action = 'start' | 'cancel';
type Message = { tone: 'success' | 'error'; title: string };

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(e48Locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
    date,
  );
}

export function E48Route() {
  const text = e48Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [stepUpAction, setStepUpAction] = useState<Action | null>(null);
  const [stepUpError, setStepUpError] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    getAccountDeletion(controller.signal)
      .then((view) => setLoad({ kind: 'ready', view }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const run = useCallback(
    async (action: Action) => {
      setBusy(true);
      setMessage(undefined);
      try {
        const view = await (action === 'start'
          ? requestAccountDeletion()
          : cancelAccountDeletion());
        setLoad({ kind: 'ready', view: action === 'start' ? view : null });
        setMessage({
          tone: 'success',
          title: action === 'start' ? text.started : text.cancelled,
        });
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 403 &&
          error.code === 'step_up_required'
        ) {
          setStepUpError(undefined);
          setStepUpAction(action);
        } else if (
          error instanceof ApiError &&
          error.status === 409 &&
          error.errors.some((issue) => issue.code === 'last_admin')
        ) {
          setMessage({ tone: 'error', title: text.lastAdmin });
        } else if (error instanceof ApiError && error.status === 404 && action === 'cancel') {
          setLoad({ kind: 'ready', view: null });
          setMessage({ tone: 'error', title: text.notFound });
        } else {
          setMessage({ tone: 'error', title: text.actionError });
        }
      } finally {
        setBusy(false);
      }
    },
    [text],
  );

  const verify = useCallback(async () => {
    const action = stepUpAction;
    if (!action) return;
    setBusy(true);
    setStepUpError(undefined);
    try {
      await runStepUp();
    } catch {
      setStepUpError(text.stepUpFailed);
      setBusy(false);
      return;
    }
    setStepUpAction(null);
    setBusy(false);
    await run(action);
  }, [stepUpAction, run, text]);

  let state: E48ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'failed') {
    state =
      load.status === 403
        ? { kind: 'forbidden', title: text.forbiddenTitle }
        : {
            kind: 'error',
            title: text.errorTitle,
            action: <Button onPress={retry}>{text.retry}</Button>,
          };
  } else if (!load.view || load.view.status !== 'pending') {
    state = { kind: 'empty', title: text.emptyTitle, description: text.emptyDescription };
  }

  const pending =
    load.kind === 'ready' && load.view && load.view.status === 'pending'
      ? {
          statusLabel: text.statusLabel,
          status: text.statusPending,
          purgeAtLabel: text.purgeAt,
          purgeAt: formatDate(load.view.purge_at),
          requestedAtLabel: text.requestedAt,
          requestedAt: formatDate(load.view.requested_at),
        }
      : undefined;

  return (
    <E48Screen
      title={text.title}
      description={text.description}
      sectionTitle={text.sectionTitle}
      state={state}
      pending={pending}
      message={message}
      startLabel={text.start}
      cancelLabel={text.cancel}
      onStart={() => setConfirmOpen(true)}
      onCancel={() => void run('cancel')}
      isBusy={busy}
      confirm={{
        isOpen: confirmOpen,
        onOpenChange: setConfirmOpen,
        title: text.confirmTitle,
        body: text.confirmBody,
        cancelLabel: text.confirmCancel,
        confirmLabel: text.confirmAction,
        onConfirm: () => void run('start'),
      }}
      stepUp={{
        isOpen: stepUpAction !== null,
        onOpenChange: (open) => {
          if (!open) setStepUpAction(null);
        },
        title: text.stepUpTitle,
        body: text.stepUpBody,
        actionLabel: text.stepUpAction,
        onVerify: () => void verify(),
        isBusy: busy,
        error: stepUpError,
        closeLabel: text.stepUpClose,
      }}
    />
  );
}
