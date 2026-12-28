/** Litre cost of the batches in date order, one line for each recipe. The table has the text. */

export interface TrendPoint {
  id: string;
  /** Recipe of the batch: the points of one recipe make one line. */
  series: string;
  value: number;
  outlier: boolean;
  label: string;
}

const WIDTH = 640;
const HEIGHT = 200;
const PAD = 14;
/** Number of chart colors of the design tokens. */
export const SERIES_COLORS = 6;

export function CostTrend({
  points,
  series,
  title,
}: {
  /** Oldest first. */
  points: TrendPoint[];
  /** Recipe ids in legend order. */
  series: string[];
  title: string;
}) {
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (index: number) =>
    points.length === 1 ? WIDTH / 2 : PAD + (index * (WIDTH - 2 * PAD)) / (points.length - 1);
  // A flat series stays in the middle.
  const y = (value: number) =>
    high === low ? HEIGHT / 2 : HEIGHT - PAD - ((value - low) / (high - low)) * (HEIGHT - 2 * PAD);

  return (
    <svg
      className="batch-cost__chart"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={title}
    >
      {series.map((id, order) => (
        <g key={id} data-series={(order % SERIES_COLORS) + 1}>
          <polyline
            className="batch-cost__line"
            points={points
              .flatMap((p, i) => (p.series === id ? [`${x(i)},${y(p.value)}`] : []))
              .join(' ')}
          />
          {points.map((p, i) =>
            p.series === id ? (
              <circle
                key={p.id}
                className="batch-cost__point"
                data-outlier={p.outlier || undefined}
                cx={x(i)}
                cy={y(p.value)}
                r={p.outlier ? 7 : 4}
              >
                <title>{p.label}</title>
              </circle>
            ) : null,
          )}
        </g>
      ))}
    </svg>
  );
}
