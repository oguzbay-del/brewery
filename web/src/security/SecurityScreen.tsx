import { useEffect, useState } from 'react';
import { ApiError } from '../api/errors';
import {
  deletePasskey,
  listIdentities,
  listPasskeys,
  listSessions,
  revokeSession,
  unlinkIdentity,
  type IdentitySummary,
  type PasskeySummary,
  type SessionItem,
} from './api';
import { securityText } from './text';
import './security.css';

type ListState<T> = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: T[] };

function stepUpError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'step_up_required';
}

export interface SecurityScreenProps {
  workspaceId?: string;
}

export default function SecurityScreen(props: SecurityScreenProps) {
  void props;
  const strings = securityText();
  const [sessions, setSessions] = useState<ListState<SessionItem>>({ kind: 'loading' });
  const [identities, setIdentities] = useState<ListState<IdentitySummary>>({ kind: 'loading' });
  const [passkeys, setPasskeys] = useState<ListState<PasskeySummary>>({ kind: 'loading' });
  const [message, setMessage] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    listSessions().then(
      (page) => {
        if (active) setSessions({ kind: 'ready', items: page.items });
      },
      () => {
        if (active) setSessions({ kind: 'error' });
      },
    );
    listIdentities().then(
      (page) => {
        if (active) setIdentities({ kind: 'ready', items: page.items });
      },
      () => {
        if (active) setIdentities({ kind: 'error' });
      },
    );
    listPasskeys().then(
      (page) => {
        if (active) setPasskeys({ kind: 'ready', items: page.items });
      },
      () => {
        if (active) setPasskeys({ kind: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [nonce]);

  function reload() {
    setSessions({ kind: 'loading' });
    setIdentities({ kind: 'loading' });
    setPasskeys({ kind: 'loading' });
    setNonce((value) => value + 1);
  }

  async function removeSession(session: SessionItem) {
    if (!window.confirm(strings.confirmRemove)) return;
    try {
      await revokeSession(session.id);
      reload();
    } catch (error) {
      setMessage(stepUpError(error) ? strings.stepUp : strings.error);
    }
  }

  async function removeIdentity(identity: IdentitySummary) {
    if (!window.confirm(strings.confirmRemove)) return;
    try {
      await unlinkIdentity(identity.id);
      reload();
    } catch (error) {
      setMessage(stepUpError(error) ? strings.stepUp : strings.error);
    }
  }

  async function removePasskey(passkey: PasskeySummary) {
    if (!window.confirm(strings.confirmRemove)) return;
    try {
      await deletePasskey(passkey.id);
      reload();
    } catch (error) {
      setMessage(stepUpError(error) ? strings.stepUp : strings.error);
    }
  }

  function section<T>(title: string, state: ListState<T>, render: (item: T) => React.ReactNode) {
    return (
      <section className="security__section" aria-label={title}>
        <h2>{title}</h2>
        {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
        {state.kind === 'error' && <p role="alert">{strings.error}</p>}
        {state.kind === 'ready' && state.items.length === 0 && <p>{strings.empty}</p>}
        {state.kind === 'ready' && state.items.length > 0 && (
          <ul className="security__list">{state.items.map(render)}</ul>
        )}
      </section>
    );
  }

  return (
    <main className="security" data-testid="security-screen">
      <h1>{strings.title}</h1>
      {message && (
        <p role="alert">
          {message}{' '}
          <button type="button" onClick={() => setMessage(null)}>
            {strings.retry}
          </button>
        </p>
      )}
      {section(strings.sessions, sessions, (session) => (
        <li key={session.id}>
          <strong>{session.device_name}</strong>
          {session.current && <span>{strings.current}</span>}
          <span>{session.client}</span>
          <button type="button" onClick={() => void removeSession(session)}>
            {strings.remove}
          </button>
        </li>
      ))}
      {section(strings.identities, identities, (identity) => (
        <li key={identity.id}>
          <strong>{identity.provider}</strong>
          {identity.label && <span>{identity.label}</span>}
          <button type="button" onClick={() => void removeIdentity(identity)}>
            {strings.remove}
          </button>
        </li>
      ))}
      {section(strings.passkeys, passkeys, (passkey) => (
        <li key={passkey.id}>
          <strong>{passkey.name}</strong>
          <button type="button" onClick={() => void removePasskey(passkey)}>
            {strings.remove}
          </button>
        </li>
      ))}
    </main>
  );
}
