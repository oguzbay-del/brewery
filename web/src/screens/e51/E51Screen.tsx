import { useId } from 'react';
import { formatGravity, formatNumber, isGravityCode, withUnit } from '../../i18n/numbers';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import {
  StateView,
  type StateViewProps,
  Button,
  Callout,
  DataTable,
  SummaryCard,
  type SummaryCardProps,
} from '../../kit';
import { e51Text } from './text';
import './E51Screen.css';
import { Heading } from '../../kit/Elements/Elements';

interface Contribution {
  id: string;
  ingredient: string;
  basis: string;
  value: string;
}

export type CalculationExplanation = components['schemas']['CalculationExplanation'];

export type E51ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      calculation?: CalculationExplanation;
      metric?: SummaryCardProps;
      breakdown?: {
        title: string;
        labels: { ingredient: string; basis: string; value: string };
        contributions: Contribution[];
        explanation: { title: string; detail: string };
      };
      breakdownUnavailable?: string;
      settings?: { label: string; detail: string; onPress: () => void };
      comparisons?: SummaryCardProps[];
      done?: { label: string; onPress: () => void };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

/** A gravity keeps three decimals; another metric shows at most the precision of the server. */
function metricValue({ value, unit, precision }: CalculationExplanation['metrics'][number]) {
  return isGravityCode(unit)
    ? formatGravity(value)
    : formatNumber(value, { maximumFractionDigits: precision });
}

function CalculationView({ calculation }: { calculation: CalculationExplanation }) {
  const text = e51Text();
  const { source } = calculation;
  const sourceName =
    source === 'stored' || source === 'engine' ? text.source[source] : text.source.unknown;
  return (
    <section className="e51-panel">
      <p className="e51-calculation-meta">
        {`${text.sourceLabel}: ${sourceName} · ${text.schema} v${calculation.schema_version} · ${text.engine} ${calculation.engine_version}`}
      </p>
      {calculation.metrics.map((metric) => (
        <div key={metric.metric} className="e51-metric">
          <Heading level={2}>
            {metric.metric} = {withUnit(metricValue(metric), metric.unit)}
          </Heading>
          <p className="e51-precision">
            {text.precision}: {metric.precision}
          </p>
        </div>
      ))}
      <p>{text.detailsUnavailable}</p>
    </section>
  );
}

export function E51Screen(props: E51ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e51-screen" aria-labelledby={titleId}>
      <header>
        <Heading level={1} id={titleId}>
          {title}
        </Heading>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          {props.metric && <SummaryCard {...props.metric} />}
          {props.calculation ? (
            <CalculationView calculation={props.calculation} />
          ) : props.breakdown ? (
            <section className="e51-panel">
              <Heading level={2}>{props.breakdown.title}</Heading>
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
            {props.done && <Button onPress={props.done.onPress}>{props.done.label}</Button>}
          </div>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
