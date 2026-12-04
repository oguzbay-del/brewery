import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  FieldGroup,
  SelectField,
  TextField,
  Toggle,
  type SelectFieldProps,
  type TextFieldProps,
  type ToggleProps,
} from '../../kit';
import './E57Screen.css';

interface RoutingRule {
  id: string;
  name: string;
  detail?: string;
  destination: SelectFieldProps;
}

export type E57ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      priorities: { title: string; rules: RoutingRule[] };
      preferences: {
        title: string;
        deduplicate?: ToggleProps;
        quietStart: TextFieldProps;
        quietEnd: TextFieldProps;
        digest: TextFieldProps;
        timeZone?: SelectFieldProps;
      };
      businessRouting?: {
        shifts: { title: string; rules: RoutingRule[] };
        escalation: { title: string; rules: RoutingRule[] };
        roles?: { title: string; rules: RoutingRule[] };
      };
      save: { label: string; onSubmit: () => void; disabled?: boolean };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E57Screen(props: E57ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e57-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <form
            className="e57-panel"
            onSubmit={(event) => {
              event.preventDefault();
              if (!props.save.disabled) props.save.onSubmit();
            }}
          >
            <FieldGroup legend={props.priorities.title}>
              {props.priorities.rules.map((rule) => (
                <div key={rule.id}>
                  <strong>{rule.name}</strong>
                  {rule.detail && <p>{rule.detail}</p>}
                  <SelectField {...rule.destination} />
                </div>
              ))}
            </FieldGroup>
            <FieldGroup legend={props.preferences.title}>
              {props.preferences.deduplicate && <Toggle {...props.preferences.deduplicate} />}
              <TextField {...props.preferences.quietStart} type="time" />
              <TextField {...props.preferences.quietEnd} type="time" />
              <TextField {...props.preferences.digest} type="time" />
              {props.preferences.timeZone && <SelectField {...props.preferences.timeZone} />}
            </FieldGroup>
            {props.businessRouting &&
              [
                { id: 'shifts', group: props.businessRouting.shifts },
                { id: 'escalation', group: props.businessRouting.escalation },
                { id: 'roles', group: props.businessRouting.roles },
              ].map(
                ({ id, group }) =>
                  group && (
                    <FieldGroup key={id} legend={group.title}>
                      {group.rules.map((rule) => (
                        <div key={rule.id}>
                          <strong>{rule.name}</strong>
                          {rule.detail && <p>{rule.detail}</p>}
                          <SelectField {...rule.destination} />
                        </div>
                      ))}
                    </FieldGroup>
                  ),
              )}
            <Button type="submit" isDisabled={props.save.disabled}>
              {props.save.label}
            </Button>
          </form>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
