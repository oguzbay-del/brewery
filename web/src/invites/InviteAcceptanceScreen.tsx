import { useState } from 'react';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import { acceptInvitation } from './api';
import { inviteText, type InviteText } from './text';
import './invite.css';

export interface InviteAcceptanceScreenProps {
  token?: string | null;
}

type AcceptState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'accepted' }
  | { kind: 'error'; code: number | null };

export function invitationErrorTitle(code: number | null, strings: InviteText): string {
  if (code === 401) return strings.signIn;
  if (code === 404 || code === 410) return strings.expired;
  return strings.error;
}

export default function InviteAcceptanceScreen({ token = null }: InviteAcceptanceScreenProps) {
  const strings = inviteText();
  const [state, setState] = useState<AcceptState>({ kind: 'idle' });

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
      await acceptInvitation(token);
      setState({ kind: 'accepted' });
    } catch (error) {
      const status = (error as { status?: unknown } | null)?.status;
      setState({ kind: 'error', code: typeof status === 'number' ? status : null });
    }
  }

  return (
    <section className="invite-screen" aria-labelledby="invite-title">
      <h1 id="invite-title">{strings.title}</h1>
      <p>{strings.intro}</p>
      {state.kind === 'accepted' ? (
        <Callout tone="success" title={strings.accepted} />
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
        {strings.pinBlocked}
      </Callout>
    </section>
  );
}
