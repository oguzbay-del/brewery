import { Fragment, type ReactNode } from 'react';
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
import { ScreenTip } from '../../help/ScreenTip';
import './E12Screen.css';
import { Heading } from '../../kit/Elements/Elements';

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

/**
 * One acid dose. `WaterCalculateRequest` accepts `acid`, `volume_ml` and `concentration_pct`.
 * The screen has one field for the volume and one field for the concentration.
 * The acid id selects the acid.
 */
export interface E12AcidInput {
  id: string;
  /** Label of the volume field. It contains the name of the acid. */
  volumeLabel: string;
  volumeUnit: string;
  volume: number | null;
  /** Label of the concentration field. It contains the name of the acid. */
  concentrationLabel: string;
  concentrationUnit: string;
  concentration: number | null;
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
  acids: E12AcidInput[];
  onAcidVolumeChange: (id: string, value: number | null) => void;
  onAcidConcentrationChange: (id: string, value: number | null) => void;
  calculateLabel: string;
  onCalculate: () => void;
  isCalculating?: boolean;
  /** The profile match tool. It shows between the salt fields and the results. */
  match?: ReactNode;
  resultsLegend: string;
  /** Heading of the profile match block. */
  matchLabel: string;
  /** Name of the source water profile that the server result belongs to. */
  matchProfileName?: string | null;
  results: E12Result[];
  phNote?: { title: string; body?: string; tone: CalloutTone };
  /** Disables the fields and hides the action button (for example a published version). */
  readOnly?: boolean;
  /** A note under the heading (for example why the screen is read-only). */
  notice?: { title: string; body?: string; tone: CalloutTone };
}

export function E12Screen(props: E12ScreenProps) {
  const { state } = props;

  return (
    <div className="screen-e12">
      <header className="screen-e12__header">
        <Heading level={1}>{props.title}</Heading>
        {props.description && <p>{props.description}</p>}
      </header>
      {props.notice && !state && (
        <Callout tone={props.notice.tone} title={props.notice.title}>
          {props.notice.body}
        </Callout>
      )}
      {state ? (
        <StateView
          kind={state.kind === 'forbidden' ? 'error' : state.kind}
          title={state.title}
          description={state.description}
          action={state.action}
        />
      ) : (
        <>
          {!props.readOnly && <ScreenTip id="water-mash-ph" />}
          <SelectField
            label={props.profileLabel}
            options={props.profileOptions}
            value={props.profileId}
            onChange={props.onProfileChange}
            isDisabled={props.readOnly}
          />
          <div className="screen-e12__grid">
            <FieldGroup legend={props.saltsLegend}>
              {props.salts.map((salt) => (
                <NumberField
                  key={salt.id}
                  label={salt.label}
                  unit={salt.unit}
                  value={salt.value ?? Number.NaN}
                  isDisabled={props.readOnly}
                  onChange={(value) =>
                    props.onSaltChange(salt.id, Number.isNaN(value) ? null : value)
                  }
                />
              ))}
            </FieldGroup>
            <FieldGroup legend={props.acidLegend}>
              {props.acids.map((acid) => (
                <Fragment key={acid.id}>
                  <NumberField
                    label={acid.volumeLabel}
                    unit={acid.volumeUnit}
                    value={acid.volume ?? Number.NaN}
                    isDisabled={props.readOnly}
                    onChange={(value) =>
                      props.onAcidVolumeChange(acid.id, Number.isNaN(value) ? null : value)
                    }
                  />
                  <NumberField
                    label={acid.concentrationLabel}
                    unit={acid.concentrationUnit}
                    value={acid.concentration ?? Number.NaN}
                    isDisabled={props.readOnly}
                    onChange={(value) =>
                      props.onAcidConcentrationChange(acid.id, Number.isNaN(value) ? null : value)
                    }
                  />
                </Fragment>
              ))}
            </FieldGroup>
          </div>
          {!props.readOnly && (
            <div>
              <Button onPress={props.onCalculate} isDisabled={props.isCalculating}>
                {props.calculateLabel}
              </Button>
            </div>
          )}
          {props.match}
          {props.results.length > 0 && (
            <section className="screen-e12__results" aria-label={props.resultsLegend}>
              {props.matchProfileName && (
                <header className="screen-e12__match">
                  <Heading level={2}>{props.matchLabel}</Heading>
                  <p>
                    <strong>{props.matchProfileName}</strong>
                  </p>
                </header>
              )}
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
