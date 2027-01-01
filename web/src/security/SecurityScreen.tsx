import { useEffect, useState, type FormEvent } from 'react';
import { isStepUpRequired } from '../api/errors';
import { runStepUp } from '../screens/e48/api';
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
import { canRegisterPasskey, registerPasskey } from './passkey';
import { securityText } from './text';
import './security.css';
import { Form, Heading, Input, Label, List, ListItem } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

type ListState<T> = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: T[] };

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
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<(() => Promise<void>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [passkeyName, setPasskeyName] = useState('');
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

  /** Runs a change. A change that needs a second step is kept for the step-up button. */
  async function change(action: () => Promise<void>, done?: string, failed = strings.error) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setNotice(null);
    setPending(null);
    try {
      await action();
      setNotice(done ?? null);
      reload();
    } catch (error) {
      if (isStepUpRequired(error)) {
        setPending(() => () => change(action, done, failed));
        setMessage(strings.stepUp);
      } else {
        setMessage(failed);
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify(retry: () => Promise<void>) {
    setBusy(true);
    try {
      await runStepUp();
    } catch {
      setMessage(strings.verifyFailed);
      return;
    } finally {
      setBusy(false);
    }
    await retry();
  }

  function removeSession(session: SessionItem) {
    if (!window.confirm(strings.confirmRemove)) return;
    void change(() => revokeSession(session.id));
  }

  function removeIdentity(identity: IdentitySummary) {
    if (!window.confirm(strings.confirmRemove)) return;
    void change(() => unlinkIdentity(identity.id));
  }

  function removePasskey(passkey: PasskeySummary) {
    if (!window.confirm(strings.confirmRemove)) return;
    void change(() => deletePasskey(passkey.id));
  }

  function addPasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(
      async () => {
        await registerPasskey(passkeyName.trim());
        setPasskeyName('');
      },
      strings.passkeyAdded,
      strings.passkeyFailed,
    );
  }

  function section<T>(title: string, state: ListState<T>, render: (item: T) => React.ReactNode) {
    return (
      <section className="security__section" aria-label={title}>
        <Heading level={2}>{title}</Heading>
        {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
        {state.kind === 'error' && <p role="alert">{strings.error}</p>}
        {state.kind === 'ready' && state.items.length === 0 && <p>{strings.empty}</p>}
        {state.kind === 'ready' && state.items.length > 0 && (
          <List className="security__list">{state.items.map(render)}</List>
        )}
      </section>
    );
  }

  return (
    <div className="security" data-testid="security-screen">
      <Heading level={1}>{strings.title}</Heading>
      {message && (
        <p role="alert">
          {message}{' '}
          {pending && (
            <Button
              variant="primary"
              type="button"
              isDisabled={busy}
              onClick={() => void verify(pending)}
            >
              {strings.verify}
            </Button>
          )}
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setMessage(null);
              setPending(null);
            }}
          >
            {strings.retry}
          </Button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {section(strings.sessions, sessions, (session) => (
        <ListItem key={session.id}>
          <strong>{session.device_name}</strong>
          {session.current && <span>{strings.current}</span>}
          <span>{session.client}</span>
          <Button variant="secondary" type="button" onClick={() => removeSession(session)}>
            {strings.remove}
          </Button>
        </ListItem>
      ))}
      {section(strings.identities, identities, (identity) => (
        <ListItem key={identity.id}>
          <strong>{identity.provider}</strong>
          {identity.label && <span>{identity.label}</span>}
          <Button variant="secondary" type="button" onClick={() => removeIdentity(identity)}>
            {strings.remove}
          </Button>
        </ListItem>
      ))}
      {section(strings.passkeys, passkeys, (passkey) => (
        <ListItem key={passkey.id}>
          <strong>{passkey.name}</strong>
          <Button variant="secondary" type="button" onClick={() => removePasskey(passkey)}>
            {strings.remove}
          </Button>
        </ListItem>
      ))}
      {canRegisterPasskey() ? (
        <Form className="security__add" onSubmit={addPasskey}>
          <Label className="security__field">
            <span>{strings.passkeyName}</span>
            <Input
              value={passkeyName}
              maxLength={100}
              onChange={(event) => setPasskeyName(event.target.value)}
            />
          </Label>
          <Button variant="secondary" type="submit" isDisabled={busy}>
            {strings.addPasskey}
          </Button>
        </Form>
      ) : (
        <p>{strings.passkeyUnsupported}</p>
      )}
    </div>
  );
}
