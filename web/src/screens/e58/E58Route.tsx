import { useCallback, useEffect, useId, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { Button, Callout, Dialog, SegmentedControl, StateView, StatusBadge } from '../../kit';
import { useWorkspaceActions } from '../../workspace/useWorkspace';
import { runStepUp } from '../e48/api';
import { getWorkspaceMode, setWorkspaceMode, type Mode, type WorkspaceModeView } from './api';
import { e58Text, type E58Text } from './text';
import './E58Route.css';
import { Heading, List, ListItem, TextLink } from '../../kit/Elements/Elements';

const START_HASH = '#/';
const SECURITY_HASH = '#/settings/security';
const SIGN_IN_HASH = '#/signin';

export interface E58RouteProps {
  workspaceId: string;
  /** The mode of the session. A member without the permission sees only this. */
  mode?: Mode;
  /** The `workspace.manage` permission. The server checks it again. */
  canManage: boolean;
}

type Load =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; workspace: WorkspaceModeView };

type Result =
  | { kind: 'done'; mode: Mode }
  | { kind: 'step_up'; mode: Mode; failed: boolean }
  | { kind: 'enroll' | 'sign_in' | 'stale' | 'forbidden' | 'error' };

function modeOf(value: string): Mode {
  return value === 'business' ? 'business' : 'home';
}

/** What a failed change means for the user. */
function resultOf(error: unknown, mode: Mode): Result {
  if (!(error instanceof ApiError)) return { kind: 'error' };
  if (error.code === 'step_up_required') {
    const gap = error.errors[0]?.code;
    if (gap === 'passkey_enrollment_required') return { kind: 'enroll' };
    if (gap === 'reauthentication_required') return { kind: 'sign_in' };
    return { kind: 'step_up', mode, failed: false };
  }
  if (error.status === 412) return { kind: 'stale' };
  if (error.status === 403) return { kind: 'forbidden' };
  return { kind: 'error' };
}

/** Settings › Workspace › Mode (E58, `pane-md`). */
export function E58Route({ workspaceId, mode, canManage }: E58RouteProps) {
  const text = e58Text();
  return (
    <div className="e58-screen">
      <Heading level={1}>{text.title}</Heading>
      {canManage ? (
        <ModeControl key={workspaceId} workspaceId={workspaceId} text={text} />
      ) : (
        <>
          {mode && <StatusBadge tone="neutral" label={text.modes[mode]} />}
          <p>{text.readOnly}</p>
        </>
      )}
      <ModeFacts text={text} />
    </div>
  );
}

function ModeFacts({ text }: { text: E58Text }) {
  const headingId = useId();
  return (
    <>
      <section aria-labelledby={headingId}>
        <Heading level={2} id={headingId}>
          {text.businessOnly}
        </Heading>
        <List className="e58-screen__features">
          {text.businessFeatures.map((feature) => (
            <ListItem key={feature}>{feature}</ListItem>
          ))}
        </List>
      </section>
      <Callout tone="info" title={text.retention} />
    </>
  );
}

function ModeControl({ workspaceId, text }: { workspaceId: string; text: E58Text }) {
  const locale = useLocale();
  const { reload } = useWorkspaceActions();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [asked, setAsked] = useState<Mode | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getWorkspaceMode(workspaceId, controller.signal).then(
      (workspace) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', workspace });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: 'failed' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const change = useCallback(
    async (next: Mode, version: number, verifyFirst: boolean) => {
      setBusy(true);
      setResult(null);
      try {
        if (verifyFirst) {
          try {
            await runStepUp();
          } catch {
            setResult({ kind: 'step_up', mode: next, failed: true });
            return;
          }
        }
        const workspace = await setWorkspaceMode(workspaceId, next, version);
        setLoad({ kind: 'ready', workspace });
        setResult({ kind: 'done', mode: modeOf(workspace.mode) });
        // The session, the navigation and the modules follow the new mode.
        reload();
      } catch (error: unknown) {
        const failure = resultOf(error, next);
        setResult(failure);
        if (failure.kind === 'stale') setAttempt((value) => value + 1);
      } finally {
        setBusy(false);
      }
    },
    [workspaceId, reload],
  );

  if (load.kind === 'loading') return <StateView kind="loading" title={text.loading} />;
  if (load.kind === 'failed') {
    return (
      <StateView
        kind="error"
        title={text.loadError}
        action={
          <Button
            onPress={() => {
              setLoad({ kind: 'loading' });
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </Button>
        }
      />
    );
  }

  const { workspace } = load;
  const current = modeOf(workspace.mode);
  const count = (value: number) => value.toLocaleString(locale);

  return (
    <>
      <SegmentedControl
        label={text.modeLabel}
        options={[
          { value: 'home', label: text.modes.home },
          { value: 'business', label: text.modes.business },
        ]}
        value={current}
        onChange={(value) => setAsked(modeOf(value))}
        isDisabled={busy}
      />
      {busy && <p role="status">{text.saving}</p>}
      {result && (
        <ResultMessage
          result={result}
          text={text}
          busy={busy}
          onVerify={(next) => void change(next, workspace.version, true)}
        />
      )}
      {asked && (
        <Dialog
          variant="confirmation"
          isOpen
          onOpenChange={(open) => {
            if (!open) setAsked(null);
          }}
          title={text.confirmTitle[asked]}
          cancelLabel={text.cancel}
          confirmLabel={text.confirm[asked]}
          onConfirm={() => void change(asked, workspace.version, false)}
        >
          <p>{text.confirmBody[asked]}</p>
          {asked === 'home' && workspace.other_members > 0 && (
            <p>{text.members(count(workspace.other_members))}</p>
          )}
          {asked === 'home' && workspace.shared_devices > 0 && (
            <p>{text.devices(count(workspace.shared_devices))}</p>
          )}
        </Dialog>
      )}
    </>
  );
}

function ResultMessage({
  result,
  text,
  busy,
  onVerify,
}: {
  result: Result;
  text: E58Text;
  busy: boolean;
  onVerify: (mode: Mode) => void;
}) {
  switch (result.kind) {
    case 'done':
      return (
        <Callout
          tone="success"
          title={text.done[result.mode]}
          action={<TextLink href={START_HASH}>{text.openStart}</TextLink>}
        />
      );
    case 'step_up':
      return (
        <Callout
          tone={result.failed ? 'error' : 'warning'}
          title={result.failed ? text.stepUpFailed : text.stepUp}
          action={
            <Button isDisabled={busy} onPress={() => onVerify(result.mode)}>
              {text.stepUpAction}
            </Button>
          }
        >
          {text.stepUpDetail}
        </Callout>
      );
    case 'enroll':
      return (
        <Callout
          tone="warning"
          title={text.enroll}
          action={<TextLink href={SECURITY_HASH}>{text.enrollAction}</TextLink>}
        >
          {text.enrollDetail}
        </Callout>
      );
    case 'sign_in':
      return (
        <Callout
          tone="warning"
          title={text.signInAgain}
          action={<TextLink href={SIGN_IN_HASH}>{text.signInAgain}</TextLink>}
        >
          {text.signInAgainDetail}
        </Callout>
      );
    case 'stale':
      return (
        <Callout tone="warning" title={text.stale}>
          {text.staleDetail}
        </Callout>
      );
    case 'forbidden':
      return <Callout tone="error" title={text.forbidden} />;
    case 'error':
      return <Callout tone="error" title={text.error} />;
  }
}
