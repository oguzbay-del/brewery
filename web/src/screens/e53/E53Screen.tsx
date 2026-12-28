import type { ReactNode } from 'react';
import { Button, Callout, FieldGroup, NumberField, StateView, TextField } from '../../kit';
import './E53Screen.css';
import { Form, Heading } from '../../kit/Elements/Elements';

export interface E53ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E53Ion {
  id: string;
  label: string;
  unit: string;
  value: number | null;
  error?: string;
}

export interface E53ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E53ScreenState;
  nameLabel: string;
  name: string;
  onNameChange: (name: string) => void;
  nameError?: string;
  ionsLegend: string;
  ions: E53Ion[];
  onIonChange: (id: string, value: number | null) => void;
  submitLabel: string;
  onSubmit: () => void;
  isSubmitting?: boolean;
  formError?: string;
  notice?: string;
  /** Set when the user has no permission to save. */
  isReadOnly?: boolean;
}

export function E53Screen(props: E53ScreenProps) {
  const { state, isReadOnly } = props;

  return (
    <div className="screen-e53">
      <header className="screen-e53__header">
        <Heading level={1}>{props.title}</Heading>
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
        <Form
          className="screen-e53__form"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
        >
          <TextField
            label={props.nameLabel}
            value={props.name}
            onChange={props.onNameChange}
            errorMessage={props.nameError}
            isInvalid={Boolean(props.nameError)}
            isReadOnly={isReadOnly}
          />
          <FieldGroup legend={props.ionsLegend} isDisabled={isReadOnly}>
            <div className="screen-e53__ions">
              {props.ions.map((ion) => (
                <NumberField
                  key={ion.id}
                  label={ion.label}
                  unit={ion.unit}
                  value={ion.value ?? Number.NaN}
                  onChange={(value) =>
                    props.onIonChange(ion.id, Number.isNaN(value) ? null : value)
                  }
                  errorMessage={ion.error}
                  isInvalid={Boolean(ion.error)}
                />
              ))}
            </div>
          </FieldGroup>
          {props.formError && <Callout tone="error" title={props.formError} />}
          {props.notice && <Callout tone="success" title={props.notice} />}
          <div>
            <Button type="submit" isDisabled={isReadOnly || props.isSubmitting}>
              {props.submitLabel}
            </Button>
          </div>
        </Form>
      )}
    </div>
  );
}
