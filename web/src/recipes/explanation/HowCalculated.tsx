import { useEffect, useState } from 'react';
import { formatGravity, formatNumber, withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import { getRecipeVersionCalculation, type RecipeVersionCalculation } from './api';
import './explanation.css';
import { DescList, Detail, Heading, Term } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

const resultFields = [
  'og_sg',
  'fg_sg',
  'abv_pct',
  'ibu',
  'color_srm',
  'honey_pct',
  'est_cells_ml',
] as const;

export interface HowCalculatedLabels {
  title: string;
  version: (number: number) => string;
  loading: string;
  unavailable: string;
  error: string;
  denied: string;
  retry: string;
  batchVolume: string;
  boilTime: string;
  efficiency: string;
  serverResult: string;
  source: string;
  engineVersion: string;
  results: Record<(typeof resultFields)[number], string>;
  volumeUnit: string;
  timeUnit: string;
  percentUnit: string;
}

export interface HowCalculatedProps {
  workspaceId: string;
  versionId: string;
  canRead: boolean;
  labels: HowCalculatedLabels;
}

type LoadState =
  | { key: string; status: 'ready'; version: RecipeVersionCalculation }
  | { key: string; status: 'error' | 'denied' };

function display(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return formatNumber(value);
  if (typeof value === 'string' && value !== '') return value;
  return '–';
}

/** OG and FG show three decimals, IBU and SRM one, every other value at most three. */
function displayResult(field: (typeof resultFields)[number], value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (field === 'og_sg' || field === 'fg_sg') return formatGravity(value);
    if (field === 'ibu' || field === 'color_srm') {
      return formatNumber(value, { maximumFractionDigits: 1 });
    }
  }
  return display(value);
}

export default function HowCalculated({
  workspaceId,
  versionId,
  canRead,
  labels,
}: HowCalculatedProps) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const key = JSON.stringify([workspaceId, versionId, attempt]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    getRecipeVersionCalculation(workspaceId, versionId, controller.signal).then(
      (version) => {
        if (!controller.signal.aborted) setState({ key, status: 'ready', version });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            key,
            status: error instanceof ApiError && error.status === 403 ? 'denied' : 'error',
          });
        }
      },
    );
    return () => controller.abort();
  }, [canRead, key, versionId, workspaceId]);

  if (!canRead) return <Callout tone="warning" title={labels.denied} />;
  const current = state?.key === key ? state : null;

  return (
    <section className="how-calculated" aria-labelledby="how-calculated-title">
      <Heading level={2} id="how-calculated-title">
        {labels.title}
      </Heading>
      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.status === 'denied' && <StateView kind="error" title={labels.denied} />}
      {current?.status === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {labels.retry}
            </Button>
          }
        />
      )}
      {current?.status === 'ready' && current.version.calc_summary === null && (
        <StateView kind="empty" title={labels.unavailable} />
      )}
      {current?.status === 'ready' && current.version.calc_summary !== null && (
        <>
          <p>{labels.version(current.version.number)}</p>
          <DescList className="how-calculated__inputs">
            <Term>{labels.batchVolume}</Term>
            <Detail>{withUnit(display(current.version.batch_volume_l), labels.volumeUnit)}</Detail>
            <Term>{labels.boilTime}</Term>
            <Detail>{withUnit(display(current.version.boil_time_min), labels.timeUnit)}</Detail>
            <Term>{labels.efficiency}</Term>
            <Detail>{withUnit(display(current.version.efficiency_pct), labels.percentUnit)}</Detail>
          </DescList>
          <Heading level={3}>{labels.serverResult}</Heading>
          <DescList className="how-calculated__results">
            {resultFields.map((field) => {
              const summary = current.version.calc_summary;
              if (summary?.[field] === undefined || summary[field] === null) return null;
              return (
                <div key={field}>
                  <Term>{labels.results[field]}</Term>
                  <Detail>{displayResult(field, summary[field])}</Detail>
                </div>
              );
            })}
          </DescList>
          <DescList className="how-calculated__meta">
            <Term>{labels.source}</Term>
            <Detail>{display(current.version.calc_summary.source)}</Detail>
            <Term>{labels.engineVersion}</Term>
            <Detail>{display(current.version.calc_summary.engine_version)}</Detail>
          </DescList>
        </>
      )}
    </section>
  );
}
