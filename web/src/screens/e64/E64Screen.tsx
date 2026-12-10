import type { ReactNode } from 'react';
import { Button, Callout, StateView, SummaryCard, TextField } from '../../kit';
import './E64Screen.css';

export interface E64ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E64PinForm {
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  submitLabel: string;
  onSubmit: () => void;
  isSaving?: boolean;
  savedMessage?: string;
  error?: string;
}

export interface E64ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E64ScreenState;
  workspaceLabel: string;
  workspaceName: string;
  roleLabel: string;
  roleName: string;
  /** Set for an expired or used invite. The accept action is hidden. */
  expired?: { title: string; body?: string; action?: ReactNode };
  /** Set after the join. The accept action is hidden. */
  accepted?: { title: string; body?: string };
  /** Set on a shared device after the join. The PIN form is shown. */
  pinForm?: E64PinForm;
  acceptLabel: string;
  onAccept: () => void;
  isAccepting?: boolean;
}

export function E64Screen(props: E64ScreenProps) {
  const { state, expired, accepted, pinForm } = props;

  return (
    <div className="screen-e64">
      <header className="screen-e64__header">
        <h1>{props.title}</h1>
        {props.description && <p>{props.description}</p>}
      </header>
      {state ? (
        <StateView
          kind={state.kind === 'forbidden' ? 'error' : state.kind}
          title={state.title}
          description={state.description}
          action={state.action}
        />
      ) : (
        <>
          <div className="screen-e64__summary">
            <SummaryCard label={props.workspaceLabel} value={props.workspaceName} />
            <SummaryCard label={props.roleLabel} value={props.roleName} />
          </div>
          {expired ? (
            <Callout tone="error" title={expired.title} action={expired.action}>
              {expired.body}
            </Callout>
          ) : accepted ? (
            <>
              <Callout tone="success" title={accepted.title}>
                {accepted.body}
              </Callout>
              {pinForm && (
                <form
                  className="screen-e64__form screen-e64__pin"
                  onSubmit={(event) => {
                    event.preventDefault();
                    pinForm.onSubmit();
                  }}
                >
                  <h2>{pinForm.label}</h2>
                  {pinForm.description && <p>{pinForm.description}</p>}
                  <TextField
                    label={pinForm.label}
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={pinForm.value}
                    onChange={pinForm.onChange}
                    isInvalid={Boolean(pinForm.error)}
                  />
                  {pinForm.error && <Callout tone="error" title={pinForm.error} />}
                  {pinForm.savedMessage && <Callout tone="success" title={pinForm.savedMessage} />}
                  <div>
                    <Button type="submit" isDisabled={pinForm.isSaving}>
                      {pinForm.submitLabel}
                    </Button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <form
              className="screen-e64__form"
              onSubmit={(event) => {
                event.preventDefault();
                props.onAccept();
              }}
            >
              <div>
                <Button type="submit" isDisabled={props.isAccepting}>
                  {props.acceptLabel}
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
