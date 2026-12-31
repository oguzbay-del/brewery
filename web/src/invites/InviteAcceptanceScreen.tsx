import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../kit/Button/Button';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import {
  acceptInvitation,
  previewInvitation,
  setMemberPin,
  type AcceptedInvitation,
  type InvitationPreview,
} from './api';
import { resolveLocale } from '../i18n/catalog';
import { inviteText, type InviteText } from './text';
import './invite.css';
import { recipeHash, BATCHES_HASH } from '../shell/screenLinks';
import { useWorkspaceActions } from '../workspace/WorkspaceProvider';
import { DescList, Detail, Form, Heading, Input, Label, Term } from '../kit/Elements/Elements';

export interface InviteAcceptanceScreenProps {
  token?: string | null;
}

type AcceptState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'accepted'; invitation: AcceptedInvitation }
  | { kind: 'error'; code: number | null };

type PreviewState =
  | { kind: 'loading' }
  | { kind: 'ready'; preview: InvitationPreview }
  | { kind: 'error'; code: number | null };

type PinState = { kind: 'idle' } | { kind: 'pending' } | { kind: 'saved' } | { kind: 'error' };

export function invitationErrorTitle(
  code: number | null,
  strings: Pick<InviteText, 'signIn' | 'expired' | 'error'> &
    Partial<Pick<InviteText, 'conflict' | 'forbidden'>>,
): string {
  if (code === 401) return strings.signIn;
  if (code === 403) return strings.forbidden ?? strings.error;
  if (code === 404 || code === 410) return strings.expired;
  if (code === 409) return strings.conflict ?? strings.error;
  return strings.error;
}

/** The token cannot be used any more: an unknown, used, revoked or expired invitation. */
function isGone(code: number | null): boolean {
  return code === 404 || code === 410;
}

function formatExpiry(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(resolveLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function statusOf(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : null;
}

/** A share of one recipe or batch opens that record in the workspace of the friend. */
function SharedRecordLink({
  invitation,
  strings,
  onOpen,
}: {
  invitation: AcceptedInvitation;
  strings: InviteText;
  onOpen: (hash: string) => void;
}) {
  const { scope_kind: kind, scope_id: id } = invitation;
  if (!id || (kind !== 'recipe' && kind !== 'batch')) return null;
  return (
    <Button
      variant="primary"
      onPress={() => onOpen(kind === 'recipe' ? recipeHash(id) : BATCHES_HASH)}
    >
      {kind === 'recipe' ? strings.openRecipe : strings.openBatch}
    </Button>
  );
}

/**
 * The key resets every token-bound state (preview, accept result, PIN) when the token changes,
 * so the data and actions of the previous invitation never show for a new link.
 */
export default function InviteAcceptanceScreen(props: InviteAcceptanceScreenProps) {
  return <InviteAcceptanceBody key={props.token ?? ''} {...props} />;
}

function InviteAcceptanceBody({ token = null }: InviteAcceptanceScreenProps) {
  const strings = inviteText();
  const [preview, setPreview] = useState<PreviewState>({ kind: 'loading' });
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [state, setState] = useState<AcceptState>({ kind: 'idle' });
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<PinState>({ kind: 'idle' });
  const [pinInvalid, setPinInvalid] = useState(false);
  const { reload } = useWorkspaceActions();

  // E64 reads the invitation before the user accepts it (`invitations_preview`).
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    previewInvitation(token, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setPreview({ kind: 'ready', preview: result });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setPreview({ kind: 'error', code: statusOf(error) });
      },
    );
    return () => controller.abort();
  }, [token, previewAttempt]);

  if (!token) {
    return (
      <section className="invite-screen">
        <StateView kind="empty" title={strings.missingTitle} description={strings.missing} />
      </section>
    );
  }

  async function accept() {
    if (!token || state.kind === 'pending') return;
    setState({ kind: 'pending' });
    try {
      const invitation = await acceptInvitation(token);
      setState({ kind: 'accepted', invitation });
    } catch (error) {
      setState({ kind: 'error', code: statusOf(error) });
    }
  }

  async function savePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== 'accepted' || pinState.kind === 'pending') return;
    if (!/^\d{6}$/.test(pin)) {
      setPinInvalid(true);
      return;
    }

    setPinInvalid(false);
    setPinState({ kind: 'pending' });
    try {
      await setMemberPin(state.invitation.workspace_id, { pin });
      setPin('');
      setPinState({ kind: 'saved' });
    } catch {
      setPinState({ kind: 'error' });
    }
  }

  // The server answers `404` for an unknown, used or revoked token, and `expired` after the end.
  // The token can also become unusable between the preview and the accept.
  const unusable =
    (preview.kind === 'ready' && preview.preview.status === 'expired') ||
    (preview.kind === 'error' && preview.code === 404) ||
    (state.kind === 'error' && isGone(state.code));
  const forbidden = state.kind === 'error' && state.code === 403;

  return (
    <section className="invite-screen" aria-labelledby="invite-title">
      <Heading level={1} id="invite-title">
        {strings.title}
      </Heading>
      <p>{strings.intro}</p>
      {state.kind === 'accepted' ? (
        <>
          <Callout tone="success" title={strings.accepted} />
          <SharedRecordLink
            invitation={state.invitation}
            strings={strings}
            onOpen={(hash) => {
              reload(state.invitation.workspace_id);
              window.location.hash = hash;
            }}
          />
          <Form className="invite-screen__pin" onSubmit={(event) => void savePin(event)}>
            <Heading level={2}>{strings.pinLabel}</Heading>
            <p>{strings.pinIntro}</p>
            <Label>
              <span>{strings.pinLabel}</span>
              <Input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={pin}
                onChange={(event) => setPin(event.currentTarget.value)}
                disabled={pinState.kind === 'pending'}
                aria-invalid={pinInvalid}
              />
            </Label>
            {pinInvalid && <Callout tone="error" title={strings.pinInvalid} />}
            {pinState.kind === 'saved' && <Callout tone="success" title={strings.pinSaved} />}
            {pinState.kind === 'error' && <Callout tone="error" title={strings.pinError} />}
            <Button variant="primary" type="submit" isDisabled={pinState.kind === 'pending'}>
              {pinState.kind === 'pending' ? strings.pinSaving : strings.pinSave}
            </Button>
          </Form>
        </>
      ) : preview.kind === 'loading' ? (
        <StateView kind="loading" title={strings.previewLoading} />
      ) : unusable ? (
        <Callout tone="warning" title={strings.expired} />
      ) : forbidden ? (
        <Callout tone="error" title={strings.forbidden} />
      ) : (
        <>
          {preview.kind === 'ready' && (
            <DescList className="invite-screen__details" aria-label={strings.detailsLabel}>
              <Term>{strings.workspace}</Term>
              <Detail>{preview.preview.workspace_name}</Detail>
              <Term>{strings.role}</Term>
              <Detail>{preview.preview.role_name}</Detail>
              <Term>{strings.expires}</Term>
              <Detail>{formatExpiry(preview.preview.expires_at)}</Detail>
            </DescList>
          )}
          {preview.kind === 'error' && (
            <Callout
              tone="error"
              title={strings.previewError}
              action={
                <Button
                  variant="secondary"
                  onPress={() => {
                    setPreview({ kind: 'loading' });
                    setPreviewAttempt((n) => n + 1);
                  }}
                >
                  {strings.retry}
                </Button>
              }
            />
          )}
          <Button
            variant="secondary"
            type="button"
            isDisabled={state.kind === 'pending'}
            onClick={() => void accept()}
          >
            {state.kind === 'pending' ? strings.accepting : strings.accept}
          </Button>
          {state.kind === 'error' && (
            <Callout tone="error" title={invitationErrorTitle(state.code, strings)} />
          )}
          <p>{strings.pinAfterAccept}</p>
        </>
      )}
    </section>
  );
}
