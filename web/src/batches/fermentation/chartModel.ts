// Pure mapping from API data to chart geometry. No brewing calculation lives here: the
// values come from the server as they are; this file only places them on the screen.

export type ChartRange = 'day' | 'week' | 'month' | 'all';

export const chartRanges: ChartRange[] = ['day', 'week', 'month', 'all'];

const DAY_MS = 24 * 60 * 60 * 1000;

const rangeMs: Record<Exclude<ChartRange, 'all'>, number> = {
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
};

export interface ChartMeasurement {
  id: string;
  kind: string;
  value: number;
  measured_at: string;
}

/** One step of the fermentation profile snapshot of the recipe version. */
export interface TargetStep {
  name: string;
  days: number;
  tempC: number;
}

/** One target segment on the time axis. */
export interface TargetSegment {
  name: string;
  fromMs: number;
  toMs: number;
  tempC: number;
}

export interface ChartPoint {
  id: string;
  x: number;
  y: number;
  value: number;
  atMs: number;
}

export interface ChartTick {
  value: number;
  position: number;
}

export interface ChartBand {
  name: string;
  x: number;
  width: number;
  y: number;
  tempC: number;
}

export interface ChartModel {
  width: number;
  height: number;
  plot: { left: number; right: number; top: number; bottom: number };
  gravity: ChartPoint[];
  temperature: ChartPoint[];
  bands: ChartBand[];
  gravityTicks: ChartTick[];
  temperatureTicks: ChartTick[];
  timeTicks: ChartTick[];
  latestGravity: ChartPoint | null;
  latestTemperature: ChartPoint | null;
  fromMs: number;
  toMs: number;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Reads the `fermentation_snapshot` of a recipe version: `{steps: [{name, days, temp_c}]}`.
 * A step without `days` may carry `duration_min` (the shape of the profile library).
 * Steps without a finite temperature or a positive duration are dropped.
 */
export function parseTargetSteps(snapshot: unknown): TargetStep[] {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const steps = (snapshot as { steps?: unknown }).steps;
  if (!Array.isArray(steps)) return [];
  const result: TargetStep[] = [];
  for (const raw of steps) {
    if (!raw || typeof raw !== 'object') continue;
    const step = raw as Record<string, unknown>;
    const tempC = finite(step.temp_c);
    const minutes = finite(step.duration_min);
    const days = finite(step.days) ?? (minutes === null ? null : minutes / (24 * 60));
    if (tempC === null || days === null || days <= 0) continue;
    result.push({ name: typeof step.name === 'string' ? step.name : '', days, tempC });
  }
  return result;
}

/** Places the profile steps one after the other from the start time. */
export function targetSegments(steps: TargetStep[], startAt: string | null): TargetSegment[] {
  if (!startAt) return [];
  let fromMs = Date.parse(startAt);
  if (!Number.isFinite(fromMs)) return [];
  return steps.map((step) => {
    const toMs = fromMs + step.days * DAY_MS;
    const segment = { name: step.name, fromMs, toMs, tempC: step.tempC };
    fromMs = toMs;
    return segment;
  });
}

interface StepLike {
  kind: string;
  actual_start_at?: string | null;
  planned_start_at?: string | null;
}

/** The start of the profile: the `ferment` step start (actual, else planned), else the brew start. */
export function profileStartAt(steps: StepLike[], batchStartedAt: string | null | undefined) {
  const ferment = steps.find((step) => step.kind === 'ferment');
  return ferment?.actual_start_at ?? ferment?.planned_start_at ?? batchStartedAt ?? null;
}

function niceStep(span: number, count: number): number {
  const raw = span / Math.max(count, 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10;
  return nice * power;
}

function niceDomain(values: number[], minSpan: number): [number, number] {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < minSpan) {
    const middle = (min + max) / 2;
    min = middle - minSpan / 2;
    max = middle + minSpan / 2;
  }
  const step = niceStep(max - min, 4);
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step];
}

function ticks(domain: [number, number], count: number): number[] {
  const step = niceStep(domain[1] - domain[0], count);
  const result: number[] = [];
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  for (let value = domain[0]; value <= domain[1] + step / 2; value += step) {
    result.push(Number(value.toFixed(decimals)));
  }
  return result;
}

export interface ChartOptions {
  range: ChartRange;
  width?: number;
  height?: number;
}

/**
 * Builds the chart geometry. The window ends at the latest measurement and goes back by the
 * range. Gravity uses the left axis, temperature and the target band the right axis.
 */
export function buildChartModel(
  measurements: ChartMeasurement[],
  segments: TargetSegment[],
  { range, width = 700, height = 220 }: ChartOptions,
): ChartModel | null {
  const usable = measurements
    .filter((item) => item.kind === 'sg' || item.kind === 'temp_c')
    .map((item) => ({ ...item, atMs: Date.parse(item.measured_at) }))
    .filter((item) => Number.isFinite(item.atMs) && Number.isFinite(item.value))
    .sort((left, right) => left.atMs - right.atMs || left.id.localeCompare(right.id));
  const last = usable.at(-1);
  if (!last) return null;

  const toMs = last.atMs;
  const earliest = usable[0]?.atMs ?? toMs;
  const fromMs = range === 'all' ? earliest : Math.max(earliest, toMs - rangeMs[range]);
  const inRange = usable.filter((item) => item.atMs >= fromMs && item.atMs <= toMs);
  const visibleSegments = segments.filter(
    (segment) => segment.toMs > fromMs && segment.fromMs < toMs,
  );
  const timeSpan = Math.max(toMs - fromMs, 60 * 60 * 1000);
  const start = toMs - timeSpan;

  const plot = { left: 52, right: width - 48, top: 16, bottom: height - 28 };
  const x = (atMs: number) => plot.left + ((atMs - start) / timeSpan) * (plot.right - plot.left);

  const gravityItems = inRange.filter((item) => item.kind === 'sg');
  const temperatureItems = inRange.filter((item) => item.kind === 'temp_c');

  const gravityDomain: [number, number] =
    gravityItems.length > 0
      ? niceDomain(
          gravityItems.map((item) => item.value),
          0.01,
        )
      : [1, 1.06];
  const temperatureValues = [
    ...temperatureItems.map((item) => item.value),
    ...visibleSegments.map((segment) => segment.tempC),
  ];
  const temperatureDomain: [number, number] =
    temperatureValues.length > 0 ? niceDomain(temperatureValues, 4) : [10, 25];

  const yFor = (domain: [number, number]) => (value: number) =>
    plot.bottom - ((value - domain[0]) / (domain[1] - domain[0])) * (plot.bottom - plot.top);
  const gravityY = yFor(gravityDomain);
  const temperatureY = yFor(temperatureDomain);

  const toPoints = (items: typeof inRange, y: (value: number) => number): ChartPoint[] =>
    items.map((item) => ({
      id: item.id,
      x: x(item.atMs),
      y: y(item.value),
      value: item.value,
      atMs: item.atMs,
    }));

  const gravity = toPoints(gravityItems, gravityY);
  const temperature = toPoints(temperatureItems, temperatureY);
  const bands = visibleSegments.map((segment) => {
    const left = x(Math.max(segment.fromMs, start));
    const right = x(Math.min(segment.toMs, toMs));
    return {
      name: segment.name,
      x: left,
      width: Math.max(right - left, 1),
      y: temperatureY(segment.tempC),
      tempC: segment.tempC,
    };
  });

  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = start + fraction * timeSpan;
    return { value, position: x(value) };
  });

  return {
    width,
    height,
    plot,
    gravity,
    temperature,
    bands,
    gravityTicks: ticks(gravityDomain, 4).map((value) => ({ value, position: gravityY(value) })),
    temperatureTicks: ticks(temperatureDomain, 4).map((value) => ({
      value,
      position: temperatureY(value),
    })),
    timeTicks,
    latestGravity: gravity.at(-1) ?? null,
    latestTemperature: temperature.at(-1) ?? null,
    fromMs: start,
    toMs,
  };
}

/** SVG path through the points in time order. */
export function linePath(points: ChartPoint[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ');
}
