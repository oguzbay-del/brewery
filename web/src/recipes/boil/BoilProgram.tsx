import { useEffect, useId, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Button, StateView } from '../../kit';
import { getRecipeBoilVersion, type HopLine, type RecipeBoilVersion } from './api';
import './boilProgram.css';

const HOP_USAGES = ['boil', 'dry_hop', 'mash', 'first_wort', 'whirlpool'] as const;
type HopUsage = (typeof HOP_USAGES)[number];

export interface BoilProgramLabels {
  title: string;
  loading: string;
  error: string;
  denied: string;
  empty: string;
  retry: string;
  boilTime: string;
  boilVolume: string;
  totalBitterness: string;
  ingredient: string;
  amount: string;
  alpha: string;
  use: string;
  time: string;
  temperature: string;
  minuteUnit: string;
  volumeUnit: string;
  massUnit: string;
  bitternessUnit: string;
  temperatureUnit: string;
  unknown: string;
  noValue: string;
  usages: Record<HopUsage, string>;
}

export interface BoilProgramProps {
  workspaceId: string;
  versionId: string;
  labels: BoilProgramLabels;
  locale?: string;
  callbacks?: {
    getVersion: typeof getRecipeBoilVersion;
  };
}

type LoadState =
  | { key: string; status: 'loading' | 'error' | 'denied' }
  | { key: string; status: 'ready'; data: RecipeBoilVersion };

function hopUsage(value: string | null | undefined, labels: BoilProgramLabels): string {
  const usage = HOP_USAGES.find((candidate) => candidate === value);
  return usage ? labels.usages[usage] : labels.unknown;
}

function formatNumber(
  value: number | null | undefined,
  locale?: string,
  maximumFractionDigits = 3,
): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

function formatMeasurement(
  value: number | null | undefined,
  unit: string,
  fallback: string,
  locale?: string,
  maximumFractionDigits?: number,
): string {
  const formatted = formatNumber(value, locale, maximumFractionDigits);
  return formatted ? `${formatted}\u00A0${unit}` : fallback;
}

function amount(hop: HopLine, labels: BoilProgramLabels, locale?: string): string {
  const value = formatNumber(hop.amount_kg * 1000, locale);
  return value ? `${value}\u00A0${labels.massUnit}` : labels.noValue;
}

function BoilHopTable({
  hops,
  labels,
  locale,
}: {
  hops: HopLine[];
  labels: BoilProgramLabels;
  locale?: string;
}) {
  return (
    <div
      className="boil-program__table-region"
      data-scroll-region
      role="region"
      aria-label={labels.ingredient}
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th scope="col">{labels.ingredient}</th>
            <th scope="col">{labels.amount}</th>
            <th scope="col">{labels.alpha}</th>
            <th scope="col">{labels.use}</th>
            <th scope="col">{labels.time}</th>
            <th scope="col">{labels.temperature}</th>
          </tr>
        </thead>
        <tbody>
          {hops.map((hop, index) => {
            const name = hop.name || hop.ingredient_id || `${labels.ingredient} ${index + 1}`;
            const alpha = formatNumber(hop.alpha_pct, locale);
            const time = formatNumber(hop.time_min, locale);
            const temperature = formatNumber(hop.whirlpool_temp_c, locale);
            return (
              <tr key={hop.id ?? `${hop.ingredient_id ?? name}-${index}`}>
                <th scope="row">{name}</th>
                <td>{amount(hop, labels, locale)}</td>
                <td>{alpha ? `${alpha}%` : labels.noValue}</td>
                <td>{hopUsage(hop.usage, labels)}</td>
                <td>{time ? `${time}\u00A0${labels.minuteUnit}` : labels.noValue}</td>
                <td>
                  {temperature ? `${temperature}\u00A0${labels.temperatureUnit}` : labels.noValue}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function BoilProgram({
  workspaceId,
  versionId,
  labels,
  locale,
  callbacks,
}: BoilProgramProps) {
  const getVersion = callbacks?.getVersion ?? getRecipeBoilVersion;
  const titleId = useId();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const key = JSON.stringify([workspaceId, versionId, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getVersion(workspaceId, versionId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, status: 'ready', data });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          key,
          status: error instanceof ApiError && error.status === 403 ? 'denied' : 'error',
        });
      },
    );
    return () => controller.abort();
  }, [getVersion, key, versionId, workspaceId]);

  const current = state?.key === key ? state : null;
  const retry = (
    <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
      {labels.retry}
    </Button>
  );

  return (
    <section className="boil-program" aria-labelledby={titleId} data-state={current?.status}>
      <header>
        <h1 id={titleId}>{labels.title}</h1>
        {current?.status === 'ready' && (
          <dl className="boil-program__summary">
            <div>
              <dt>{labels.boilTime}</dt>
              <dd>
                {formatMeasurement(
                  current.data.boil_time_min,
                  labels.minuteUnit,
                  labels.noValue,
                  locale,
                )}
              </dd>
            </div>
            <div>
              <dt>{labels.boilVolume}</dt>
              <dd>
                {formatMeasurement(
                  current.data.boil_volume_l,
                  labels.volumeUnit,
                  labels.noValue,
                  locale,
                )}
              </dd>
            </div>
            <div>
              <dt>{labels.totalBitterness}</dt>
              <dd>
                {formatMeasurement(
                  current.data.calc_summary?.ibu,
                  labels.bitternessUnit,
                  labels.noValue,
                  locale,
                  1,
                )}
              </dd>
            </div>
          </dl>
        )}
      </header>

      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.status === 'error' && (
        <StateView kind="error" title={labels.error} action={retry} />
      )}
      {current?.status === 'denied' && <StateView kind="error" title={labels.denied} />}
      {current?.status === 'ready' &&
        ((current.data.hops?.length ?? 0) === 0 ? (
          <StateView kind="empty" title={labels.empty} />
        ) : (
          <BoilHopTable hops={current.data.hops ?? []} labels={labels} locale={locale} />
        ))}
    </section>
  );
}
