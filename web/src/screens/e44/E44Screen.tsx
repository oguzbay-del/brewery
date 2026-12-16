import type { ReactNode } from 'react';
import { Button, Callout, StateView } from '../../kit';
import './E44Screen.css';

export interface E44ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E44Field {
  id: string;
  label: string;
  value: string;
}

/** No metadata or preview API exists yet. The data comes from props only. */
export interface E44ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E44ScreenState;
  fieldsLabel: string;
  fields: E44Field[];
  /** Printing creates new codes on the server. Tell the user before they act. */
  printNotice?: { title: string; body?: string };
  printLabel: string;
  onPrint: () => void;
  isPrinting?: boolean;
  canPrint?: boolean;
}

export function E44Screen(props: E44ScreenProps) {
  const { state } = props;

  return (
    <div className="screen-e44">
      <header className="screen-e44__header">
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
          {/* Label information comes from the server through props. This view does not print. */}
          <dl className="screen-e44__fields" aria-label={props.fieldsLabel}>
            {props.fields.map((field) => (
              <div key={field.id} className="screen-e44__field">
                <dt>{field.label}</dt>
                <dd>{field.value}</dd>
              </div>
            ))}
          </dl>
          {/* The print action is separate from the information view and runs only on press. */}
          {props.printNotice && (
            <Callout tone="info" title={props.printNotice.title}>
              {props.printNotice.body}
            </Callout>
          )}
          <div>
            <Button
              onPress={props.onPrint}
              isDisabled={props.canPrint === false || props.isPrinting}
            >
              {props.printLabel}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
