import { describe, expect, it } from 'vitest';
import {
  buildChartModel,
  linePath,
  parseTargetSteps,
  profileStartAt,
  targetSegments,
  type ChartMeasurement,
} from './chartModel';

const day = 24 * 60 * 60 * 1000;
const start = Date.parse('2026-12-01T00:00:00.000Z');

function at(days: number): string {
  return new Date(start + days * day).toISOString();
}

const readings: ChartMeasurement[] = [
  { id: 'sg-1', kind: 'sg', value: 1.052, measured_at: at(0) },
  { id: 't-1', kind: 'temp_c', value: 18, measured_at: at(0) },
  { id: 'ph-1', kind: 'ph', value: 4.4, measured_at: at(1) },
  { id: 'sg-2', kind: 'sg', value: 1.03, measured_at: at(2) },
  { id: 't-2', kind: 'temp_c', value: 19.5, measured_at: at(2) },
  { id: 'sg-3', kind: 'sg', value: 1.013, measured_at: at(5) },
];

describe('parseTargetSteps', () => {
  it('reads the steps of the profile snapshot', () => {
    expect(
      parseTargetSteps({
        schema_version: 1,
        steps: [
          { name: 'Primary', days: 7, temp_c: 18 },
          { name: 'Rest', duration_min: 2880, temp_c: 21 },
          { name: 'No temperature', days: 3 },
          { name: 'No duration', temp_c: 2, days: 0 },
        ],
      }),
    ).toEqual([
      { name: 'Primary', days: 7, tempC: 18 },
      { name: 'Rest', days: 2, tempC: 21 },
    ]);
  });

  it('returns no step for a missing or malformed snapshot', () => {
    expect(parseTargetSteps(null)).toEqual([]);
    expect(parseTargetSteps({ steps: 'x' })).toEqual([]);
    expect(parseTargetSteps({ steps: [null, 4] })).toEqual([]);
  });
});

describe('targetSegments and profileStartAt', () => {
  it('places the steps one after the other from the start', () => {
    const segments = targetSegments(
      [
        { name: 'Primary', days: 7, tempC: 18 },
        { name: 'Rest', days: 2, tempC: 21 },
      ],
      at(0),
    );
    expect(segments).toEqual([
      { name: 'Primary', fromMs: start, toMs: start + 7 * day, tempC: 18 },
      { name: 'Rest', fromMs: start + 7 * day, toMs: start + 9 * day, tempC: 21 },
    ]);
  });

  it('has no segment without a valid start', () => {
    expect(targetSegments([{ name: 'P', days: 7, tempC: 18 }], null)).toEqual([]);
    expect(targetSegments([{ name: 'P', days: 7, tempC: 18 }], 'not a date')).toEqual([]);
  });

  it('uses the ferment step start, then its plan, then the brew start', () => {
    expect(
      profileStartAt(
        [
          { kind: 'boil', actual_start_at: at(-1) },
          { kind: 'ferment', actual_start_at: at(0), planned_start_at: at(1) },
        ],
        at(-2),
      ),
    ).toBe(at(0));
    expect(profileStartAt([{ kind: 'ferment', planned_start_at: at(1) }], at(-2))).toBe(at(1));
    expect(profileStartAt([], at(-2))).toBe(at(-2));
    expect(profileStartAt([], null)).toBeNull();
  });
});

describe('buildChartModel', () => {
  it('returns null without gravity or temperature readings', () => {
    expect(buildChartModel([readings[2]!], [], { range: 'all' })).toBeNull();
    expect(buildChartModel([], [], { range: 'all' })).toBeNull();
  });

  it('maps gravity and temperature to their axes in time order', () => {
    const model = buildChartModel([...readings].reverse(), [], { range: 'all' });
    expect(model).not.toBeNull();
    if (!model) return;
    expect(model.gravity.map((point) => point.id)).toEqual(['sg-1', 'sg-2', 'sg-3']);
    expect(model.temperature.map((point) => point.id)).toEqual(['t-1', 't-2']);
    expect(model.gravity[0]!.x).toBeCloseTo(model.plot.left);
    expect(model.gravity[2]!.x).toBeCloseTo(model.plot.right);
    // Higher gravity is higher on the screen (smaller y).
    expect(model.gravity[0]!.y).toBeLessThan(model.gravity[2]!.y);
    expect(model.latestGravity?.value).toBe(1.013);
    expect(model.latestTemperature?.value).toBe(19.5);
    for (const point of [...model.gravity, ...model.temperature]) {
      expect(point.y).toBeGreaterThanOrEqual(model.plot.top);
      expect(point.y).toBeLessThanOrEqual(model.plot.bottom);
    }
  });

  it('keeps only the readings of the selected range', () => {
    const model = buildChartModel(readings, [], { range: 'day' });
    expect(model?.gravity.map((point) => point.id)).toEqual(['sg-3']);
    expect(model?.temperature).toEqual([]);
    const week = buildChartModel(readings, [], { range: 'week' });
    expect(week?.gravity).toHaveLength(3);
  });

  it('draws the visible target segments on the temperature axis', () => {
    const segments = targetSegments(
      [
        { name: 'Primary', days: 3, tempC: 18 },
        { name: 'Rest', days: 4, tempC: 22 },
        { name: 'Cold', days: 3, tempC: 2 },
      ],
      at(0),
    );
    const model = buildChartModel(readings, segments, { range: 'all' });
    expect(model?.bands.map((band) => band.name)).toEqual(['Primary', 'Rest']);
    const temps = model?.temperatureTicks.map((tick) => tick.value) ?? [];
    expect(Math.max(...temps)).toBeGreaterThanOrEqual(22);
    const [primary, rest] = model?.bands ?? [];
    expect(primary!.y).toBeGreaterThan(rest!.y);
    expect(rest!.x + rest!.width).toBeCloseTo(model!.plot.right);
  });

  it('writes an SVG path through the points', () => {
    expect(
      linePath([
        { id: 'a', x: 1, y: 2, value: 0, atMs: 0 },
        { id: 'b', x: 3.25, y: 4, value: 0, atMs: 1 },
      ]),
    ).toBe('M1.0,2.0 L3.3,4.0');
    expect(linePath([])).toBe('');
  });
});
