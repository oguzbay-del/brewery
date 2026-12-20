import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  Callout,
  DataTable,
  SelectField,
  SummaryCard,
  type SelectFieldProps,
  type SummaryCardProps,
} from '../../kit';
import './E13Screen.css';

interface MashStep {
  id: string;
  name: string;
  method: string;
  temperature: string;
  duration: string;
  water: string;
}

export type E13ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      mash: {
        title: string;
        profile: SelectFieldProps;
        sparge?: SelectFieldProps;
        columns: Record<Exclude<keyof MashStep, 'id'>, string>;
        steps: MashStep[];
        /** Shown when `steps` is empty (catalog key `ui.mash_profiles.empty_steps`). */
        emptyTitle: string;
        temperatureProfile?: SummaryCardProps[];
        note?: { title: string; detail: string };
      };
      starter: {
        title: string;
        yeast: string;
        metrics: SummaryCardProps[];
        stirMethod?: SelectFieldProps;
        alternative?: string;
        reminder?: { label: string; onPress: () => void };
      };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E13Screen(props: E13ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e13-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <section className="e13-panel">
            <h2>{props.mash.title}</h2>
            <SelectField {...props.mash.profile} />
            {props.mash.sparge && <SelectField {...props.mash.sparge} />}
            {props.mash.steps.length === 0 ? (
              <p className="e13-mash-empty">{props.mash.emptyTitle}</p>
            ) : (
              <DataTable
                aria-label={props.mash.title}
                rows={props.mash.steps}
                columns={[
                  { id: 'name', header: props.mash.columns.name, render: (step) => step.name },
                  {
                    id: 'method',
                    header: props.mash.columns.method,
                    render: (step) => step.method,
                  },
                  {
                    id: 'temperature',
                    header: props.mash.columns.temperature,
                    render: (step) => step.temperature,
                  },
                  {
                    id: 'duration',
                    header: props.mash.columns.duration,
                    render: (step) => step.duration,
                  },
                  { id: 'water', header: props.mash.columns.water, render: (step) => step.water },
                ]}
              />
            )}
            {props.mash.temperatureProfile?.map((metric) => (
              <SummaryCard key={metric.label} {...metric} />
            ))}
            {props.mash.note && (
              <Callout tone="info" title={props.mash.note.title}>
                {props.mash.note.detail}
              </Callout>
            )}
          </section>
          <section className="e13-panel">
            <h2>{props.starter.title}</h2>
            <p>{props.starter.yeast}</p>
            {props.starter.metrics.map((metric) => (
              <SummaryCard key={metric.label} {...metric} />
            ))}
            {props.starter.stirMethod && <SelectField {...props.starter.stirMethod} />}
            {props.starter.alternative && <p>{props.starter.alternative}</p>}
            {props.starter.reminder && (
              <Button onPress={props.starter.reminder.onPress}>
                {props.starter.reminder.label}
              </Button>
            )}
          </section>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
