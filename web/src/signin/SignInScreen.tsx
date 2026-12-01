import { useEffect, useState, type FormEvent } from 'react';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import { startEmailSignIn, verifyEmailSignIn, type LoginResponse } from './api';
import { signInText } from './text';
import './signin.css';

export interface SignInScreenProps {
  token?: string | null;
}

type SignInState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'sent' }
  | { kind: 'verified'; response: LoginResponse }
  | { kind: 'error'; title: string };

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function SignInScreen({ token = null }: SignInScreenProps) {
  const strings = signInText();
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
        if (!controller.signal.aborted) setState({ kind: 'verified', response });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error', title: strings.error });
      },
    );
    return () => controller.abort();
  }, [strings.error, token]);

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
        <h1 id="signin-title">{strings.title}</h1>
        <Callout tone="warning" title={strings.accountConflict}>
          {strings.providers}
        </Callout>
      </section>
    );
  }

  if (state.kind === 'verified') {
    return (
      <section className="signin-screen" aria-labelledby="signin-title">
        <h1 id="signin-title">{strings.title}</h1>
        <Callout tone="success" title={strings.verified} />
      </section>
    );
  }

  return (
    <section className="signin-screen" aria-labelledby="signin-title">
      <h1 id="signin-title">{strings.title}</h1>
      <p className="signin-screen__intro">{strings.intro}</p>
      <form className="signin-screen__form" onSubmit={(event) => void submit(event)}>
        <label htmlFor="signin-email">{strings.email}</label>
        <input
          id="signin-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
          disabled={state.kind === 'pending'}
        />
        <button type="submit" disabled={state.kind === 'pending'}>
          {state.kind === 'pending' ? strings.sending : strings.send}
        </button>
      </form>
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
              <button type="button" onClick={() => window.location.reload()}>
                {strings.retry}
              </button>
            ) : undefined
          }
        />
      )}
    </section>
  );
}
