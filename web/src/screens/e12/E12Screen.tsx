import type { ReactNode } from 'react';
import {
  Button,
  Callout,
  type CalloutTone,
  FieldGroup,
  NumberField,
  SelectField,
  StateView,
  SummaryCard,
} from '../../kit';
import './E12Screen.css';

export interface E12ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E12SaltInput {
  id: string;
  label: string;
  unit: string;
  value: number | null;
}

export interface E12Result {
  id: string;
  label: string;
  value: string;
  unit?: string;
  description?: string;
}

export interface E12ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E12ScreenState;
  profileLabel: string;
  profileOptions: { label: string; value: string }[];
  profileId: string | null;
  onProfileChange: (profileId: string) => void;
  saltsLegend: string;
  salts: E12SaltInput[];
  onSaltChange: (id: string, value: number | null) => void;
  acidLegend: string;
  acids: E12SaltInput[];
  onAcidChange: (id: string, value: number | null) => void;
  calculateLabel: string;
  onCalculate: () => void;
  isCalculating?: boolean;
  resultsLegend: string;
  results: E12Result[];
  phNote?: { title: string; body?: string; tone: CalloutTone };
}

export function E12Screen(props: E12ScreenProps) {
  const { state } = props;

  return (
    <div className="screen-e12">
      <header className="screen-e12__header">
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
          <SelectField
            label={props.profileLabel}
            options={props.profileOptions}
            value={props.profileId}
            onChange={props.onProfileChange}
          />
          <div className="screen-e12__grid">
            <FieldGroup legend={props.saltsLegend}>
              {props.salts.map((salt) => (
                <NumberField
                  key={salt.id}
                  label={salt.label}
                  unit={salt.unit}
                  value={salt.value ?? Number.NaN}
                  onChange={(value) =>
                    props.onSaltChange(salt.id, Number.isNaN(value) ? null : value)
                  }
                />
              ))}
            </FieldGroup>
            <FieldGroup legend={props.acidLegend}>
              {props.acids.map((acid) => (
                <NumberField
                  key={acid.id}
                  label={acid.label}
                  unit={acid.unit}
                  value={acid.value ?? Number.NaN}
                  onChange={(value) =>
                    props.onAcidChange(acid.id, Number.isNaN(value) ? null : value)
                  }
                />
              ))}
            </FieldGroup>
          </div>
          <div>
            <Button onPress={props.onCalculate} isDisabled={props.isCalculating}>
              {props.calculateLabel}
            </Button>
          </div>
          {props.results.length > 0 && (
            <section className="screen-e12__results" aria-label={props.resultsLegend}>
              {props.results.map((result) => (
                <SummaryCard
                  key={result.id}
                  label={result.label}
                  value={result.value}
                  unit={result.unit}
                  description={result.description}
                />
              ))}
            </section>
          )}
          {props.phNote && (
            <Callout tone={props.phNote.tone} title={props.phNote.title}>
              {props.phNote.body}
            </Callout>
          )}
        </>
      )}
    </div>
  );
}
