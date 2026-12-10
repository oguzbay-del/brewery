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

export interface CalculationFormula {
  id: string;
  version: string;
  doc_ref?: string | null;
}

export interface CalculationInput {
  name: string;
  value: number;
  unit: string;
  origin: string;
}

export interface CalculationContribution {
  ref: string;
  value: number;
}

export interface CalculationStep {
  label: string;
  value: number;
  unit: string;
  contributions: CalculationContribution[];
}

export interface CalculationMetric {
  metric: string;
  value: number;
  unit: string;
  formula: CalculationFormula;
  inputs: CalculationInput[];
  steps: CalculationStep[];
  warnings: string[];
}

export interface CalculationExplanation {
  engine_version: string;
  schema_version: number;
  source: string;
  metrics: CalculationMetric[];
}

type CalculationInputRow = CalculationInput & { id: string };

type CalculationContributionRow = CalculationContribution & { id: string };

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

function inputRows(metric: CalculationMetric): CalculationInputRow[] {
  return metric.inputs.map((input, index) => ({
    ...input,
    id: `${metric.metric}-input-${index}`,
  }));
}

function contributionRows(step: CalculationStep): CalculationContributionRow[] {
  return step.contributions.map((contribution, index) => ({
    ...contribution,
    id: `${step.label}-contribution-${index}`,
  }));
}

function CalculationView({ calculation }: { calculation: CalculationExplanation }) {
  return (
    <section className="e51-panel">
      <p className="e51-calculation-meta">
        {`${calculation.source} · schema v${calculation.schema_version} · engine ${calculation.engine_version}`}
      </p>
      {calculation.metrics.map((metric) => {
        const rows = inputRows(metric);
        return (
          <div key={metric.metric} className="e51-metric">
            <h2>
              {metric.metric} = {metric.value} {metric.unit}
            </h2>
            <p className="e51-formula">
              {metric.formula.doc_ref
                ? `${metric.formula.id} v${metric.formula.version} (${metric.formula.doc_ref})`
                : `${metric.formula.id} v${metric.formula.version}`}
            </p>
            {rows.length > 0 && (
              <DataTable
                aria-label={`${metric.metric} inputs`}
                rows={rows}
                columns={[
                  { id: 'name', header: 'Input', render: (row) => row.name },
                  { id: 'origin', header: 'Origin', render: (row) => row.origin },
                  {
                    id: 'value',
                    header: 'Value',
                    render: (row) => `${row.value} ${row.unit}`,
                    numeric: true,
                  },
                ]}
              />
            )}
            {metric.steps.map((step) => {
              const stepRows = contributionRows(step);
              return (
                <div key={step.label} className="e51-step">
                  <h3>
                    {step.label}: {step.value} {step.unit}
                  </h3>
                  {stepRows.length > 0 && (
                    <DataTable
                      aria-label={`${step.label} contributions`}
                      rows={stepRows}
                      columns={[
                        { id: 'ref', header: 'Reference', render: (row) => row.ref },
                        {
                          id: 'value',
                          header: 'Value',
                          render: (row) => row.value,
                          numeric: true,
                        },
                      ]}
                    />
                  )}
                </div>
              );
            })}
            {metric.warnings.length > 0 && (
              <div className="e51-warnings">
                <h3>Warnings</h3>
                <ul>
                  {metric.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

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
          {props.metric && <SummaryCard {...props.metric} />}
          {props.calculation ? (
            <CalculationView calculation={props.calculation} />
          ) : props.breakdown ? (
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
            {props.done && <Button onPress={props.done.onPress}>{props.done.label}</Button>}
          </div>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
