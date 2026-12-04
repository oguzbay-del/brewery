import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  DataTable,
  Toggle,
  type ToggleProps,
} from '../../kit';
import './E54Screen.css';

interface MeasurementRow {
  id: string;
  name: string;
  profile: string;
  readings: string;
  status: string;
}
interface ImpactRow {
  id: string;
  name: string;
  current: string;
  proposed: string;
}

export type E54ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      measurements: {
        title: string;
        labels: Record<Exclude<keyof MeasurementRow, 'id'>, string>;
        rows: MeasurementRow[];
      };
      proposals: Array<{
        id: string;
        title: string;
        explanation: string;
        rows: ImpactRow[];
        labels: Record<Exclude<keyof ImpactRow, 'id'>, string>;
        applyLabel: string;
        dismissLabel: string;
        disabled?: boolean;
      }>;
      inclusion?: ToggleProps;
      onApply?: (proposalId: string) => void;
      onDismiss?: (proposalId: string) => void;
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E54Screen(props: E54ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e54-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <section className="e54-panel">
            <h2>{props.measurements.title}</h2>
            <DataTable
              aria-label={props.measurements.title}
              rows={props.measurements.rows}
              columns={[
                { id: 'name', header: props.measurements.labels.name, render: (row) => row.name },
                {
                  id: 'profile',
                  header: props.measurements.labels.profile,
                  render: (row) => row.profile,
                },
                {
                  id: 'readings',
                  header: props.measurements.labels.readings,
                  render: (row) => row.readings,
                },
                {
                  id: 'status',
                  header: props.measurements.labels.status,
                  render: (row) => row.status,
                },
              ]}
            />
            {props.inclusion && <Toggle {...props.inclusion} />}
          </section>
          {props.proposals.map((proposal) => (
            <section className="e54-panel" key={proposal.id}>
              <h2>{proposal.title}</h2>
              <p>{proposal.explanation}</p>
              {proposal.rows.length > 0 && (
                <DataTable
                  aria-label={proposal.title}
                  rows={proposal.rows}
                  columns={[
                    { id: 'name', header: proposal.labels.name, render: (row) => row.name },
                    {
                      id: 'current',
                      header: proposal.labels.current,
                      render: (row) => row.current,
                    },
                    {
                      id: 'proposed',
                      header: proposal.labels.proposed,
                      render: (row) => row.proposed,
                    },
                  ]}
                />
              )}
              <div className="e54-actions">
                {props.onApply && (
                  <Button
                    isDisabled={proposal.disabled}
                    onPress={() => props.onApply?.(proposal.id)}
                  >
                    {proposal.applyLabel}
                  </Button>
                )}
                {props.onDismiss && (
                  <Button
                    variant="secondary"
                    isDisabled={proposal.disabled}
                    onPress={() => props.onDismiss?.(proposal.id)}
                  >
                    {proposal.dismissLabel}
                  </Button>
                )}
              </div>
            </section>
          ))}
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
