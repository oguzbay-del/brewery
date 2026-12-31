import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { LegalLinks } from '../components/LegalLinks';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import {
  linkIdentity,
  listIdentities,
  listPasskeys,
  startEmailSignIn,
  verifyEmailSignIn,
  type IdentitySummary,
  type LoginResponse,
  type PasskeySummary,
} from './api';
import { continueAfterSignIn, peekReturnHash } from '../shell/signInLink';
import { useWorkspaceActions } from '../workspace/WorkspaceProvider';
import { providerSignInUrl } from './providers';
import { signInText, type SignInText } from './text';
import './signin.css';
import { Form, Heading, Input, Label, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export interface SignInScreenProps {
  token?: string | null;
  /** The error code of a failed Apple or Google sign-in (`/sign-in?error=<code>`). */
  providerError?: string | null;
}

type SignInState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'sent' }
  | { kind: 'verified'; response: LoginResponse }
  | { kind: 'error'; title: string };

type MethodListState =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: IdentitySummary[] };

type PasskeyListState =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: PasskeySummary[] };

type LinkState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'linked' }
  | { kind: 'conflict' }
  | { kind: 'step-up' }
  | { kind: 'error' };

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isConflict(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 409 || error.code === 'conflict');
}

function isStepUp(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'step_up_required';
}

interface SignInMethodsProps {
  strings: SignInText;
}

function SignInMethods({ strings }: SignInMethodsProps) {
  const [methods, setMethods] = useState<MethodListState>({ kind: 'loading' });
  const [token, setToken] = useState('');
  const [linkState, setLinkState] = useState<LinkState>({ kind: 'idle' });

  useEffect(() => {
    let active = true;
    listIdentities().then(
      (page) => {
        if (active) setMethods({ kind: 'ready', items: page.items });
      },
      () => {
        if (active) setMethods({ kind: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function submitLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = token.trim();
    if (!value) {
      setLinkState({ kind: 'error' });
      return;
    }

    setLinkState({ kind: 'pending' });
    try {
      await linkIdentity({ provider: 'email', token: value });
      setToken('');
      setLinkState({ kind: 'linked' });
      const page = await listIdentities();
      setMethods({ kind: 'ready', items: page.items });
    } catch (error) {
      if (isConflict(error)) setLinkState({ kind: 'conflict' });
      else if (isStepUp(error)) setLinkState({ kind: 'step-up' });
      else setLinkState({ kind: 'error' });
    }
  }

  return (
    <section className="signin-screen__methods" aria-label={strings.methods}>
      <Heading level={2}>{strings.methods}</Heading>
      {methods.kind === 'loading' && <p role="status">{strings.methodsLoading}</p>}
      {methods.kind === 'error' && <p role="alert">{strings.methodsError}</p>}
      {methods.kind === 'ready' && methods.items.length === 0 && <p>{strings.methodsEmpty}</p>}
      {methods.kind === 'ready' && methods.items.length > 0 && (
        <List>
          {methods.items.map((identity) => (
            <ListItem key={identity.id}>
              <strong>{identity.provider}</strong>
              {identity.label && <span>{identity.label}</span>}
            </ListItem>
          ))}
        </List>
      )}
      <Form onSubmit={(event) => void submitLink(event)}>
        <Label htmlFor="signin-link-token">{strings.linkToken}</Label>
        <Input
          id="signin-link-token"
          name="link-token"
          type="text"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.currentTarget.value)}
          disabled={linkState.kind === 'pending'}
        />
        <Button variant="secondary" type="submit" isDisabled={linkState.kind === 'pending'}>
          {linkState.kind === 'pending' ? strings.linkPending : strings.linkSubmit}
        </Button>
      </Form>
      {linkState.kind === 'linked' && <Callout tone="success" title={strings.linkLinked} />}
      {linkState.kind === 'conflict' && <Callout tone="warning" title={strings.linkConflict} />}
      {linkState.kind === 'step-up' && <Callout tone="warning" title={strings.linkStepUp} />}
      {linkState.kind === 'error' && <Callout tone="error" title={strings.linkError} />}
    </section>
  );
}

interface SignInPasskeysProps {
  strings: SignInText;
}

function SignInPasskeys({ strings }: SignInPasskeysProps) {
  const [passkeys, setPasskeys] = useState<PasskeyListState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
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
  }, []);

  return (
    <section className="signin-screen__methods" aria-label={strings.passkeys}>
      <Heading level={2}>{strings.passkeys}</Heading>
      {passkeys.kind === 'loading' && <p role="status">{strings.passkeysLoading}</p>}
      {passkeys.kind === 'error' && <p role="alert">{strings.passkeysError}</p>}
      {passkeys.kind === 'ready' && passkeys.items.length === 0 && <p>{strings.passkeysEmpty}</p>}
      {passkeys.kind === 'ready' && passkeys.items.length > 0 && (
        <List>
          {passkeys.items.map((passkey) => (
            <ListItem key={passkey.id}>
              <strong>{passkey.name}</strong>
            </ListItem>
          ))}
        </List>
      )}
    </section>
  );
}

export default function SignInScreen({ token = null, providerError = null }: SignInScreenProps) {
  const strings = signInText();
  const { reload } = useWorkspaceActions();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<SignInState>({ kind: token ? 'pending' : 'idle' });

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    verifyEmailSignIn(
      {
        token,
        client: 'web',
        remember: true,
      },
      controller.signal,
    ).then(
      (response) => {
        // The session started signed out. Read it again, else the menu sends the user back here.
        reload();
        if (!controller.signal.aborted) setState({ kind: 'verified', response });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error', title: strings.error });
      },
    );
    return () => controller.abort();
  }, [reload, strings.error, token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    if (!isEmail(value)) {
      setState({ kind: 'error', title: strings.invalid });
      return;
    }

    setState({ kind: 'pending' });
    try {
      await startEmailSignIn({ email: value, client: 'web' });
      setState({ kind: 'sent' });
    } catch {
      setState({ kind: 'error', title: strings.error });
    }
  }

  if (token && state.kind === 'pending') {
    return <StateView kind="loading" title={strings.verifying} />;
  }

  if (state.kind === 'verified' && state.response.account_hint) {
    return (
      <section className="signin-screen" aria-labelledby="signin-title">
        <Heading level={1} id="signin-title">
          {strings.title}
        </Heading>
        <Callout tone="warning" title={strings.accountConflict}>
          {strings.providers}
        </Callout>
      </section>
    );
  }

  if (state.kind === 'verified') {
    return (
      <section className="signin-screen" aria-labelledby="signin-title">
        <Heading level={1} id="signin-title">
          {strings.title}
        </Heading>
        <Callout
          tone="success"
          title={strings.verified}
          action={
            <Button variant="primary" type="button" onClick={() => continueAfterSignIn()}>
              {strings.continue}
            </Button>
          }
        />
        <SignInMethods strings={strings} />
        <SignInPasskeys strings={strings} />
      </section>
    );
  }

  return (
    <section className="signin-screen" aria-labelledby="signin-title">
      <Heading level={1} id="signin-title">
        {strings.title}
      </Heading>
      <p className="signin-screen__intro">{strings.intro}</p>
      {providerError && state.kind === 'idle' && (
        <Callout tone="error" title={strings.providerError} />
      )}
      <div className="signin-screen__providers">
        <TextLink look="button" href={providerSignInUrl('apple', peekReturnHash())}>
          {strings.apple}
        </TextLink>
        <TextLink look="button" href={providerSignInUrl('google', peekReturnHash())}>
          {strings.google}
        </TextLink>
      </div>
      <Form className="signin-screen__form" onSubmit={(event) => void submit(event)}>
        <Label htmlFor="signin-email">{strings.email}</Label>
        <Input
          id="signin-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
          disabled={state.kind === 'pending'}
        />
        <Button variant="primary" type="submit" isDisabled={state.kind === 'pending'}>
          {state.kind === 'pending' ? strings.sending : strings.send}
        </Button>
      </Form>
      {state.kind === 'sent' && (
        <Callout tone="success" title={strings.sent}>
          {strings.sentDetail}
        </Callout>
      )}
      {state.kind === 'error' && (
        <Callout
          tone="error"
          title={state.title}
          action={
            token ? (
              <Button variant="secondary" type="button" onClick={() => window.location.reload()}>
                {strings.retry}
              </Button>
            ) : undefined
          }
        />
      )}
      <LegalLinks />
    </section>
  );
}
