import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  Callout,
  FieldGroup,
  NumberField,
  SelectField,
  TextField,
  type NumberFieldProps,
  type SelectFieldProps,
  type TextFieldProps,
} from '../../kit';
import './E52Screen.css';

interface AnalysisField {
  id: string;
  input: NumberFieldProps;
}

export type E52ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      ingredientKind: SelectFieldProps;
      name: TextFieldProps;
      manufacturer?: TextFieldProps;
      origin?: TextFieldProps;
      subtype?: SelectFieldProps;
      template?: SelectFieldProps;
      analysis: { title: string; fields: AnalysisField[] };
      notice?: { title: string; detail: string };
      save: { label: string; onSubmit: () => void; disabled?: boolean };
      cancel: { label: string; onPress: () => void };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E52Screen(props: E52ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e52-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <form
            className="e52-panel"
            onSubmit={(event) => {
              event.preventDefault();
              if (!props.save.disabled) props.save.onSubmit();
            }}
          >
            <SelectField {...props.ingredientKind} />
            <TextField {...props.name} />
            {props.manufacturer && <TextField {...props.manufacturer} />}
            {props.origin && <TextField {...props.origin} />}
            {props.subtype && <SelectField {...props.subtype} />}
            {props.template && <SelectField {...props.template} />}
            <FieldGroup legend={props.analysis.title}>
              {props.analysis.fields.map(({ id, input }) => (
                <NumberField key={id} {...input} />
              ))}
            </FieldGroup>
            {props.notice && (
              <Callout tone="info" title={props.notice.title}>
                {props.notice.detail}
              </Callout>
            )}
            <div className="e52-actions">
              <Button variant="secondary" onPress={props.cancel.onPress}>
                {props.cancel.label}
              </Button>
              <Button type="submit" isDisabled={props.save.disabled}>
                {props.save.label}
              </Button>
            </div>
          </form>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
