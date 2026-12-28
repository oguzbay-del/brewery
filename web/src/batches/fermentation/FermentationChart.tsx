import { useId, useMemo, useState } from 'react';
import { SegmentedControl } from '../../kit/SegmentedControl/SegmentedControl';
import {
  buildChartModel,
  chartRanges,
  linePath,
  type ChartMeasurement,
  type ChartRange,
  type TargetSegment,
} from './chartModel';
import type { FermentationChartText } from './chartText';
import { Heading, List, ListItem } from '../../kit/Elements/Elements';

export type TargetState = 'loading' | 'ready' | 'missing' | 'error';

export interface FermentationChartProps {
  measurements: ChartMeasurement[];
  segments: TargetSegment[];
  targetState: TargetState;
  text: FermentationChartText;
  locale: string;
  initialRange?: ChartRange;
}

const BAND_HALF_HEIGHT = 6;

function isChartRange(value: string): value is ChartRange {
  return chartRanges.includes(value as ChartRange);
}

export function FermentationChart({
  measurements,
  segments,
  targetState,
  text,
  locale,
  initialRange = 'all',
}: FermentationChartProps) {
  const id = useId();
  const [range, setRange] = useState<ChartRange>(initialRange);
  const model = useMemo(
    () => buildChartModel(measurements, segments, { range }),
    [measurements, segments, range],
  );

  const gravityFormat = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  const temperatureFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const timeFormat = new Intl.DateTimeFormat(
    locale,
    range === 'day' ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' },
  );
  const fullTimeFormat = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const titleId = `${id}-title`;
  const summaryId = `${id}-summary`;

  return (
    <section className="fermentation-chart" aria-labelledby={titleId}>
      <div className="fermentation-chart__head">
        <Heading level={2} id={titleId}>
          {text.title}
        </Heading>
        <SegmentedControl
          label={text.rangeLabel}
          options={chartRanges.map((value) => ({ value, label: text.ranges[value] }))}
          value={range}
          onChange={(value) => {
            if (isChartRange(value)) setRange(value);
          }}
        />
      </div>
      {model === null ? (
        <p className="fermentation-chart__note">{text.noChartData}</p>
      ) : (
        <>
          <svg
            className="fermentation-chart__svg"
            viewBox={`0 0 ${model.width} ${model.height}`}
            width="100%"
            role="img"
            aria-label={text.chartLabel}
            aria-describedby={summaryId}
          >
            <g className="fermentation-chart__grid" aria-hidden="true">
              {model.gravityTicks.map((tick) => (
                <line
                  key={`g-${tick.value}`}
                  x1={model.plot.left}
                  x2={model.plot.right}
                  y1={tick.position}
                  y2={tick.position}
                />
              ))}
            </g>
            <g className="fermentation-chart__band" data-testid="target-band" aria-hidden="true">
              {model.bands.map((band, index) => (
                <rect
                  key={`${band.name}-${index}`}
                  x={band.x}
                  y={band.y - BAND_HALF_HEIGHT}
                  width={band.width}
                  height={BAND_HALF_HEIGHT * 2}
                  data-temp-c={band.tempC}
                />
              ))}
            </g>
            <g className="fermentation-chart__axis" aria-hidden="true">
              {model.gravityTicks.map((tick) => (
                <text
                  key={`gl-${tick.value}`}
                  x={model.plot.left - 6}
                  y={tick.position + 4}
                  textAnchor="end"
                >
                  {gravityFormat.format(tick.value)}
                </text>
              ))}
              {model.temperatureTicks.map((tick) => (
                <text
                  key={`tl-${tick.value}`}
                  x={model.plot.right + 6}
                  y={tick.position + 4}
                  textAnchor="start"
                >
                  {temperatureFormat.format(tick.value)}
                </text>
              ))}
              {model.timeTicks.map((tick, index) => (
                <text
                  key={`x-${index}`}
                  x={tick.position}
                  y={model.height - 8}
                  textAnchor={index === 0 ? 'start' : index === 4 ? 'end' : 'middle'}
                >
                  {timeFormat.format(tick.value)}
                </text>
              ))}
            </g>
            <g
              className="fermentation-chart__series fermentation-chart__series--temp"
              aria-hidden="true"
            >
              <path d={linePath(model.temperature)} data-testid="temperature-line" />
              {model.temperature.map((point) => (
                <rect key={point.id} x={point.x - 3.5} y={point.y - 3.5} width={7} height={7} />
              ))}
            </g>
            <g
              className="fermentation-chart__series fermentation-chart__series--sg"
              aria-hidden="true"
            >
              <path d={linePath(model.gravity)} data-testid="gravity-line" />
              {model.gravity.map((point) => (
                <circle key={point.id} cx={point.x} cy={point.y} r={4} />
              ))}
            </g>
          </svg>
          <List className="fermentation-chart__legend">
            <ListItem>
              <svg viewBox="0 0 12 12" aria-hidden="true" className="fermentation-chart__key--sg">
                <circle cx="6" cy="6" r="4" />
              </svg>
              {text.gravity}
            </ListItem>
            <ListItem>
              <svg viewBox="0 0 12 12" aria-hidden="true" className="fermentation-chart__key--temp">
                <rect x="2" y="2" width="8" height="8" />
              </svg>
              {text.temperature}
            </ListItem>
            {model.bands.length > 0 && (
              <ListItem>
                <svg
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                  className="fermentation-chart__key--band"
                >
                  <rect x="0" y="3" width="12" height="6" />
                </svg>
                {text.target}
              </ListItem>
            )}
          </List>
          <p id={summaryId} className="fermentation-chart__summary">
            {text.summary({
              gravity: model.latestGravity ? gravityFormat.format(model.latestGravity.value) : null,
              temperature: model.latestTemperature
                ? temperatureFormat.format(model.latestTemperature.value)
                : null,
              count: model.gravity.length + model.temperature.length,
              from: fullTimeFormat.format(model.fromMs),
              to: fullTimeFormat.format(model.toMs),
            })}
          </p>
        </>
      )}
      {targetState === 'missing' && (
        <p className="fermentation-chart__note">{text.targetMissing}</p>
      )}
      {targetState === 'error' && <p className="fermentation-chart__note">{text.targetError}</p>}
    </section>
  );
}
