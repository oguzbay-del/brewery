import type { ReactNode } from 'react';
import { Button, Callout, Dialog, StateView } from '../../kit';
import './E48Screen.css';
import { DescList, Detail, Heading, Term } from '../../kit/Elements/Elements';

export interface E48ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E48Pending {
  statusLabel: string;
  status: string;
  purgeAtLabel: string;
  purgeAt: string;
  requestedAtLabel: string;
  requestedAt: string;
}

export interface E48ScreenProps {
  title: string;
  description?: string;
  sectionTitle: string;
  /** Replaces the status area with a loading, empty, error or permission state. */
  state?: E48ScreenState;
  pending?: E48Pending;
  message?: { tone: 'success' | 'error'; title: string };
  startLabel: string;
  cancelLabel: string;
  onStart: () => void;
  onCancel: () => void;
  isBusy?: boolean;
  confirm: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    title: string;
    body: string;
    cancelLabel: string;
    confirmLabel: string;
    onConfirm: () => void;
  };
  stepUp: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    title: string;
    body: string;
    actionLabel: string;
    onVerify: () => void;
    isBusy?: boolean;
    error?: string;
    closeLabel: string;
  };
}

export function E48Screen(props: E48ScreenProps) {
  const { state, pending, message, confirm, stepUp } = props;
  return (
    <div className="screen-e48">
      <header className="screen-e48__header">
        <Heading level={1}>{props.title}</Heading>
        {props.description && <p>{props.description}</p>}
      </header>
      <section className="screen-e48__section" aria-label={props.sectionTitle}>
        <Heading level={2}>{props.sectionTitle}</Heading>
        {message && <Callout tone={message.tone} title={message.title} />}
        {state && state.kind !== 'empty' ? (
          <StateView
            kind={state.kind === 'forbidden' ? 'error' : state.kind}
            title={state.title}
            description={state.description}
            action={state.action}
          />
        ) : (
          <>
            {state && (
              <StateView kind="empty" title={state.title} description={state.description} />
            )}
            {pending && (
              <DescList className="screen-e48__facts">
                <div>
                  <Term>{pending.statusLabel}</Term>
                  <Detail>{pending.status}</Detail>
                </div>
                <div>
                  <Term>{pending.requestedAtLabel}</Term>
                  <Detail>{pending.requestedAt}</Detail>
                </div>
                <div>
                  <Term>{pending.purgeAtLabel}</Term>
                  <Detail>{pending.purgeAt}</Detail>
                </div>
              </DescList>
            )}
            <div className="screen-e48__actions">
              {pending ? (
                <Button variant="secondary" onPress={props.onCancel} isDisabled={props.isBusy}>
                  {props.cancelLabel}
                </Button>
              ) : (
                <Button variant="destructive" onPress={props.onStart} isDisabled={props.isBusy}>
                  {props.startLabel}
                </Button>
              )}
            </div>
          </>
        )}
      </section>
      <Dialog
        variant="confirmation"
        isOpen={confirm.isOpen}
        onOpenChange={confirm.onOpenChange}
        title={confirm.title}
        cancelLabel={confirm.cancelLabel}
        confirmLabel={confirm.confirmLabel}
        onConfirm={confirm.onConfirm}
      >
        <p>{confirm.body}</p>
      </Dialog>
      <Dialog
        isOpen={stepUp.isOpen}
        onOpenChange={stepUp.onOpenChange}
        title={stepUp.title}
        closeLabel={stepUp.closeLabel}
      >
        <p>{stepUp.body}</p>
        {stepUp.error && <p role="alert">{stepUp.error}</p>}
        <Button onPress={stepUp.onVerify} isDisabled={stepUp.isBusy}>
          {stepUp.actionLabel}
        </Button>
      </Dialog>
    </div>
  );
}
