import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  TextField,
  Callout,
  type TextFieldProps,
} from '../../kit';
import './E05Screen.css';

type StepField = 'started' | 'finished' | 'actual' | 'note';

interface Step {
  id: string;
  name: string;
  plan: string;
  fields: Record<StepField, Pick<TextFieldProps, 'label' | 'value' | 'isInvalid' | 'errorMessage'>>;
  deviation?: string;
}

interface Action {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

const stepFields: StepField[] = ['started', 'finished', 'actual', 'note'];

export type E05ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      steps: Step[];
      sheetTitle: string;
      scanCode?: { src: string; alt: string };
      actions: {
        print: Action;
        scan?: Action;
        save?: Action;
        add?: Action;
        markAsPlanned?: Action;
      };
      skipLabel?: (step: Step) => string;
      onSkip?: (stepId: string) => void;
      onStepChange?: (stepId: string, field: StepField, value: string) => void;
      correction?: { title: string; detail: string };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E05Screen(props: E05ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e05-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <div className="e05-actions">
            {Object.entries(props.actions).map(([id, action]) => (
              <Button
                key={id}
                variant={id === 'save' ? 'primary' : 'secondary'}
                onPress={action.onPress}
                isDisabled={action.disabled}
              >
                {action.label}
              </Button>
            ))}
          </div>
          <section className="e05-panel">
            <h2>{props.sheetTitle}</h2>
            {props.scanCode && <img src={props.scanCode.src} alt={props.scanCode.alt} />}
            <ol className="e05-sheet">
              {props.steps.map((step) => (
                <li key={step.id}>
                  <h3>{step.name}</h3>
                  <p>{step.plan}</p>
                  <div className="e05-fields">
                    {stepFields.map((field) => (
                      <TextField
                        key={field}
                        {...step.fields[field]}
                        isReadOnly={!props.onStepChange}
                        onChange={(value) => props.onStepChange?.(step.id, field, value)}
                      />
                    ))}
                  </div>
                  <dl className="e05-print-values">
                    {stepFields.map((field) => (
                      <div key={field}>
                        <dt>{step.fields[field].label}</dt>
                        <dd>{step.fields[field].value}</dd>
                      </div>
                    ))}
                  </dl>
                  {step.deviation && <p>{step.deviation}</p>}
                  {props.onSkip && props.skipLabel && (
                    <Button
                      className="e05-skip"
                      variant="secondary"
                      onPress={() => props.onSkip?.(step.id)}
                    >
                      {props.skipLabel(step)}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </section>
          {props.correction && (
            <Callout tone="info" title={props.correction.title}>
              {props.correction.detail}
            </Callout>
          )}
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
