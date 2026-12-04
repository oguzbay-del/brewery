import type { ReactNode } from 'react';
import { Button, Callout, StateView, SummaryCard, TextField } from '../../kit';
import './E64Screen.css';

export interface E64ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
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
  /** Set for an expired invite. The accept action is hidden. */
  expired?: { title: string; body?: string; action?: ReactNode };
  /** Set for a shared device. The PIN field is shown. */
  pin?: {
    label: string;
    description?: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
  };
  acceptLabel: string;
  onAccept: () => void;
  isAccepting?: boolean;
}

export function E64Screen(props: E64ScreenProps) {
  const { state, expired, pin } = props;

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
          ) : (
            <form
              className="screen-e64__form"
              onSubmit={(event) => {
                event.preventDefault();
                props.onAccept();
              }}
            >
              {pin && (
                <TextField
                  label={pin.label}
                  description={pin.description}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pin.value}
                  onChange={pin.onChange}
                  errorMessage={pin.error}
                  isInvalid={Boolean(pin.error)}
                />
              )}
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
