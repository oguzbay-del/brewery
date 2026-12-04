import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  Callout,
  DataTable,
  SummaryCard,
  type SummaryCardProps,
} from '../../kit';
import './E51Screen.css';

interface Contribution {
  id: string;
  ingredient: string;
  basis: string;
  value: string;
}

export type E51ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      metric: SummaryCardProps;
      breakdown?: {
        title: string;
        labels: { ingredient: string; basis: string; value: string };
        contributions: Contribution[];
        explanation: { title: string; detail: string };
      };
      breakdownUnavailable?: string;
      settings?: { label: string; detail: string; onPress: () => void };
      comparisons?: SummaryCardProps[];
      done: { label: string; onPress: () => void };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E51Screen(props: E51ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e51-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <SummaryCard {...props.metric} />
          {props.breakdown ? (
            <section className="e51-panel">
              <h2>{props.breakdown.title}</h2>
              <DataTable
                aria-label={props.breakdown.title}
                rows={props.breakdown.contributions}
                columns={[
                  {
                    id: 'ingredient',
                    header: props.breakdown.labels.ingredient,
                    render: (row) => row.ingredient,
                  },
                  { id: 'basis', header: props.breakdown.labels.basis, render: (row) => row.basis },
                  {
                    id: 'value',
                    header: props.breakdown.labels.value,
                    render: (row) => row.value,
                    numeric: true,
                  },
                ]}
              />
              <Callout tone="info" title={props.breakdown.explanation.title}>
                {props.breakdown.explanation.detail}
              </Callout>
            </section>
          ) : (
            props.breakdownUnavailable && (
              <StateView kind="empty" title={props.breakdownUnavailable} />
            )
          )}
          {props.comparisons?.map((metric) => (
            <SummaryCard key={metric.label} {...metric} />
          ))}
          <div className="e51-actions">
            {props.settings && (
              <div>
                <p>{props.settings.detail}</p>
                <Button variant="secondary" onPress={props.settings.onPress}>
                  {props.settings.label}
                </Button>
              </div>
            )}
            <Button onPress={props.done.onPress}>{props.done.label}</Button>
          </div>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
