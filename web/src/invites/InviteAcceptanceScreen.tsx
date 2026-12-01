import { useState, type FormEvent } from 'react';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import { acceptInvitation, setMemberPin, type AcceptedInvitation } from './api';
import { inviteText, type InviteText } from './text';
import './invite.css';

export interface InviteAcceptanceScreenProps {
  token?: string | null;
}

type AcceptState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'accepted'; invitation: AcceptedInvitation }
  | { kind: 'error'; code: number | null };

type PinState = { kind: 'idle' } | { kind: 'pending' } | { kind: 'saved' } | { kind: 'error' };

export function invitationErrorTitle(
  code: number | null,
  strings: Pick<InviteText, 'signIn' | 'expired' | 'error'>,
): string {
  if (code === 401) return strings.signIn;
  if (code === 404 || code === 410) return strings.expired;
  return strings.error;
}

export default function InviteAcceptanceScreen({ token = null }: InviteAcceptanceScreenProps) {
  const strings = inviteText();
  const [state, setState] = useState<AcceptState>({ kind: 'idle' });
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<PinState>({ kind: 'idle' });
  const [pinInvalid, setPinInvalid] = useState(false);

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
      const status = (error as { status?: unknown } | null)?.status;
      setState({ kind: 'error', code: typeof status === 'number' ? status : null });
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

  return (
    <section className="invite-screen" aria-labelledby="invite-title">
      <h1 id="invite-title">{strings.title}</h1>
      <p>{strings.intro}</p>
      {state.kind === 'accepted' ? (
        <>
          <Callout tone="success" title={strings.accepted} />
          <form className="invite-screen__pin" onSubmit={(event) => void savePin(event)}>
            <h2>{strings.pinLabel}</h2>
            <p>{strings.pinIntro}</p>
            <label>
              <span>{strings.pinLabel}</span>
              <input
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
            </label>
            {pinInvalid && <Callout tone="error" title={strings.pinInvalid} />}
            {pinState.kind === 'saved' && <Callout tone="success" title={strings.pinSaved} />}
            {pinState.kind === 'error' && <Callout tone="error" title={strings.pinError} />}
            <button type="submit" disabled={pinState.kind === 'pending'}>
              {pinState.kind === 'pending' ? strings.pinSaving : strings.pinSave}
            </button>
          </form>
        </>
      ) : (
        <>
          <button type="button" disabled={state.kind === 'pending'} onClick={() => void accept()}>
            {state.kind === 'pending' ? strings.accepting : strings.accept}
          </button>
          {state.kind === 'error' && (
            <Callout
              tone={state.code === 404 || state.code === 410 ? 'warning' : 'error'}
              title={invitationErrorTitle(state.code, strings)}
            />
          )}
        </>
      )}
      <Callout tone="info" title={strings.detailsBlocked}>
        {strings.pinAfterAccept}
      </Callout>
    </section>
  );
}
