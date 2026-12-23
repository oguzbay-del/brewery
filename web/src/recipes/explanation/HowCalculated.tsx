import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import { getRecipeVersionCalculation, type RecipeVersionCalculation } from './api';
import './explanation.css';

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
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value !== '') return value;
  return '–';
}

/** IBU and SRM show one decimal; every other server value stays as it is. */
function displayResult(field: (typeof resultFields)[number], value: unknown): string {
  if ((field === 'ibu' || field === 'color_srm') && typeof value === 'number') {
    return display(Math.round(value * 10) / 10);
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
      <h2 id="how-calculated-title">{labels.title}</h2>
      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.status === 'denied' && <StateView kind="error" title={labels.denied} />}
      {current?.status === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              {labels.retry}
            </button>
          }
        />
      )}
      {current?.status === 'ready' && current.version.calc_summary === null && (
        <StateView kind="empty" title={labels.unavailable} />
      )}
      {current?.status === 'ready' && current.version.calc_summary !== null && (
        <>
          <p>{labels.version(current.version.number)}</p>
          <dl className="how-calculated__inputs">
            <dt>{labels.batchVolume}</dt>
            <dd>
              {display(current.version.batch_volume_l)} {labels.volumeUnit}
            </dd>
            <dt>{labels.boilTime}</dt>
            <dd>
              {display(current.version.boil_time_min)} {labels.timeUnit}
            </dd>
            <dt>{labels.efficiency}</dt>
            <dd>
              {display(current.version.efficiency_pct)} {labels.percentUnit}
            </dd>
          </dl>
          <h3>{labels.serverResult}</h3>
          <dl className="how-calculated__results">
            {resultFields.map((field) => {
              const summary = current.version.calc_summary;
              if (summary?.[field] === undefined || summary[field] === null) return null;
              return (
                <div key={field}>
                  <dt>{labels.results[field]}</dt>
                  <dd>{displayResult(field, summary[field])}</dd>
                </div>
              );
            })}
          </dl>
          <dl className="how-calculated__meta">
            <dt>{labels.source}</dt>
            <dd>{display(current.version.calc_summary.source)}</dd>
            <dt>{labels.engineVersion}</dt>
            <dd>{display(current.version.calc_summary.engine_version)}</dd>
          </dl>
        </>
      )}
    </section>
  );
}
