import { useEffect, useId, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Button, StateView } from '../../kit';
import { getRecipeBoilVersion, type HopLine, type RecipeBoilVersion } from './api';
import './boilProgram.css';
import {
  DescList,
  Detail,
  HeaderCell,
  Heading,
  PlainTable,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Term,
} from '../../kit/Elements/Elements';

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
      <PlainTable>
        <TableHead>
          <TableRow>
            <HeaderCell scope="col">{labels.ingredient}</HeaderCell>
            <HeaderCell scope="col">{labels.amount}</HeaderCell>
            <HeaderCell scope="col">{labels.alpha}</HeaderCell>
            <HeaderCell scope="col">{labels.use}</HeaderCell>
            <HeaderCell scope="col">{labels.time}</HeaderCell>
            <HeaderCell scope="col">{labels.temperature}</HeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {hops.map((hop, index) => {
            const name = hop.name || hop.ingredient_id || `${labels.ingredient} ${index + 1}`;
            const alpha = formatNumber(hop.alpha_pct, locale);
            const time = formatNumber(hop.time_min, locale);
            const temperature = formatNumber(hop.whirlpool_temp_c, locale);
            return (
              <TableRow key={hop.id ?? `${hop.ingredient_id ?? name}-${index}`}>
                <HeaderCell scope="row">{name}</HeaderCell>
                <TableCell>{amount(hop, labels, locale)}</TableCell>
                <TableCell>{alpha ? `${alpha}%` : labels.noValue}</TableCell>
                <TableCell>{hopUsage(hop.usage, labels)}</TableCell>
                <TableCell>{time ? `${time}\u00A0${labels.minuteUnit}` : labels.noValue}</TableCell>
                <TableCell>
                  {temperature ? `${temperature}\u00A0${labels.temperatureUnit}` : labels.noValue}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </PlainTable>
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
        <Heading level={1} id={titleId}>
          {labels.title}
        </Heading>
        {current?.status === 'ready' && (
          <DescList className="boil-program__summary">
            <div>
              <Term>{labels.boilTime}</Term>
              <Detail>
                {formatMeasurement(
                  current.data.boil_time_min,
                  labels.minuteUnit,
                  labels.noValue,
                  locale,
                )}
              </Detail>
            </div>
            <div>
              <Term>{labels.boilVolume}</Term>
              <Detail>
                {formatMeasurement(
                  current.data.boil_volume_l,
                  labels.volumeUnit,
                  labels.noValue,
                  locale,
                )}
              </Detail>
            </div>
            <div>
              <Term>{labels.totalBitterness}</Term>
              <Detail>
                {formatMeasurement(
                  current.data.calc_summary?.ibu,
                  labels.bitternessUnit,
                  labels.noValue,
                  locale,
                  1,
                )}
              </Detail>
            </div>
          </DescList>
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
