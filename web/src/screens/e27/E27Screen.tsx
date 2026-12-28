import type { ReactNode } from 'react';
import { Button, Callout, FieldGroup, NumberField, StateView, TextField } from '../../kit';
import './E27Screen.css';
import { Form, Heading, List, ListItem } from '../../kit/Elements/Elements';

export interface E27ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E27Step {
  id: string;
  name: string;
  temperature: number | null;
  durationMin: number | null;
}

export interface E27ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E27ScreenState;
  nameLabel: string;
  name: string;
  onNameChange: (name: string) => void;
  nameError?: string;
  stepsLegend: string;
  stepNameLabel: string;
  temperatureLabel: string;
  temperatureUnit: string;
  durationLabel: string;
  durationUnit: string;
  steps: E27Step[];
  onStepChange: (id: string, patch: Partial<Omit<E27Step, 'id'>>) => void;
  addStepLabel: string;
  onAddStep: () => void;
  removeStepLabel: (step: E27Step) => string;
  onRemoveStep: (id: string) => void;
  saveLabel: string;
  onSave: () => void;
  isSaving?: boolean;
  formError?: string;
  notice?: string;
  /** Set when the user has no permission to edit. Fields and actions are disabled. */
  isReadOnly?: boolean;
}

const orNull = (value: number) => (Number.isNaN(value) ? null : value);

export function E27Screen(props: E27ScreenProps) {
  const { state, isReadOnly } = props;

  return (
    <div className="screen-e27">
      <header className="screen-e27__header">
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
          className="screen-e27__form"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSave();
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
          <FieldGroup legend={props.stepsLegend} isDisabled={isReadOnly}>
            <List ordered className="screen-e27__steps">
              {props.steps.map((step) => (
                <ListItem key={step.id} className="screen-e27__step">
                  <TextField
                    label={props.stepNameLabel}
                    value={step.name}
                    onChange={(value) => props.onStepChange(step.id, { name: value })}
                  />
                  <NumberField
                    label={props.temperatureLabel}
                    unit={props.temperatureUnit}
                    value={step.temperature ?? Number.NaN}
                    onChange={(value) =>
                      props.onStepChange(step.id, { temperature: orNull(value) })
                    }
                  />
                  <NumberField
                    label={props.durationLabel}
                    unit={props.durationUnit}
                    value={step.durationMin ?? Number.NaN}
                    onChange={(value) =>
                      props.onStepChange(step.id, { durationMin: orNull(value) })
                    }
                  />
                  <Button
                    variant="plain"
                    onPress={() => props.onRemoveStep(step.id)}
                    isDisabled={isReadOnly}
                  >
                    {props.removeStepLabel(step)}
                  </Button>
                </ListItem>
              ))}
            </List>
            <div>
              <Button variant="secondary" onPress={props.onAddStep} isDisabled={isReadOnly}>
                {props.addStepLabel}
              </Button>
            </div>
          </FieldGroup>
          {props.formError && <Callout tone="error" title={props.formError} />}
          {props.notice && <Callout tone="success" title={props.notice} />}
          <div>
            <Button type="submit" isDisabled={isReadOnly || props.isSaving}>
              {props.saveLabel}
            </Button>
          </div>
        </Form>
      )}
    </div>
  );
}
