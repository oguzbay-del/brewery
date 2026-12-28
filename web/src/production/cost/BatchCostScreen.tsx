import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import {
  Button,
  DataTable,
  SegmentedControl,
  SelectField,
  StateView,
  StatusBadge,
  SummaryCard,
  type DataTableColumn,
} from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import { List, ListItem, TextLink } from '../../kit/Elements/Elements';
import { fermentationHash } from '../../shell/screenLinks';
import { CostTrend, SERIES_COLORS } from './CostTrend';
import { getBatchCosts, type BatchCostItem, type BatchCostSummary } from './api';
import { batchCostText } from './text';
import './batchCost.css';

type Range = 'quarter' | 'year' | 'all';
type Load =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | { kind: 'ready'; report: BatchCostSummary };

const ALL = 'all';

export interface BatchCostScreenProps {
  workspaceId: string;
  /** Module access and permission `cost.view`. */
  allowed: boolean;
}

export function BatchCostScreen({ workspaceId, allowed }: BatchCostScreenProps) {
  const text = batchCostText();
  if (!allowed) return <StateView kind="error" title={text.denied} />;
  return <Report key={workspaceId} workspaceId={workspaceId} />;
}

/** The first day of a range. The server default is 12 months. */
export function rangeStart(range: Range, today: Date): string | null {
  if (range === 'year') return null;
  if (range === 'all') return '2000-01-01';
  const from = new Date(today);
  from.setUTCDate(from.getUTCDate() - 91);
  return from.toISOString().slice(0, 10);
}

function Report({ workspaceId }: { workspaceId: string }) {
  const text = batchCostText();
  const [range, setRange] = useState<Range>('year');
  const [recipe, setRecipe] = useState<string>(ALL);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const filter = {
      from: rangeStart(range, new Date()),
      recipeId: recipe === ALL ? null : recipe,
    };
    getBatchCosts(workspaceId, filter, controller.signal).then(
      (report) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', report });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && (error.status === 401 || error.status === 403);
        setLoad({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, range, recipe, attempt]);

  if (load.kind === 'loading') return <StateView kind="loading" title={text.loading} />;
  if (load.kind === 'denied') return <StateView kind="error" title={text.denied} />;
  if (load.kind === 'error') {
    return (
      <StateView
        kind="error"
        title={text.error}
        action={
          <Button
            variant="secondary"
            onPress={() => {
              setLoad({ kind: 'loading' });
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </Button>
        }
      />
    );
  }

  const { report } = load;
  const locale = text.locale;
  const money = (value: string, digits: number) =>
    new Intl.NumberFormat(locale, {
      ...(report.currency ? { style: 'currency', currency: report.currency } : {}),
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(Number(value));
  const litre = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const date = (value: string) => day.format(new Date(`${value}T00:00:00Z`));
  const batchName = (row: BatchCostItem) => (row.name ? `${row.code} · ${row.name}` : row.code);

  const counted = report.batches.filter((b) => b.status === 'ok');
  const outliers = report.batches.filter((b) => b.outlier).length;
  const excluded = report.batches.length - counted.length;
  const points = counted.map((b) => ({
    id: b.batch_id,
    series: b.recipe_id,
    value: Number(b.cost_per_l),
    outlier: b.outlier,
    label: `${batchName(b)} · ${date(b.date)} · ${text.perLitre(money(b.cost_per_l ?? '0', 2))}`,
  }));

  const series = report.recipes.filter((r) => counted.some((b) => b.recipe_id === r.id));
  const extreme = (pick: (...values: number[]) => number) =>
    money(String(pick(...points.map((p) => p.value))), 2);

  const columns: DataTableColumn<BatchCostItem & { id: string }>[] = [
    {
      id: 'batch',
      header: text.batch,
      isRowHeader: true,
      render: (row) => (
        <TextLink className="batch-cost__batch" href={fermentationHash(row.batch_id)}>
          {batchName(row)}
        </TextLink>
      ),
    },
    { id: 'recipe', header: text.recipe, render: (row) => row.recipe_name },
    { id: 'date', header: text.date, render: (row) => date(row.date) },
    {
      id: 'litres',
      header: text.litres,
      numeric: true,
      render: (row) =>
        row.volume_l == null
          ? '–'
          : `${litre.format(row.volume_l)}${row.packaged ? '' : ` (${text.notPackaged})`}`,
    },
    {
      id: 'cost',
      header: text.cost,
      numeric: true,
      render: (row) => (row.total_cost ? money(row.total_cost, 2) : '–'),
    },
    {
      id: 'per_litre',
      header: text.litreCost,
      numeric: true,
      render: (row) =>
        row.cost_per_l ? (
          <>
            {money(row.cost_per_l, 2)}
            {row.estimated && <small className="batch-cost__muted"> {text.estimated}</small>}
          </>
        ) : (
          '–'
        ),
    },
    {
      id: 'deviation',
      header: text.deviation,
      render: (row) => {
        if (row.status !== 'ok') {
          return <StatusBadge tone="neutral" label={text.statuses[row.status] ?? row.status} />;
        }
        if (row.deviation_pct == null) {
          return <span className="batch-cost__muted">{text.noBaseline}</span>;
        }
        const value = percent.format(Number(row.deviation_pct) / 100);
        if (!row.outlier) return value;
        return (
          <StatusBadge tone={Number(row.deviation_pct) > 0 ? 'warning' : 'info'} label={value} />
        );
      },
    },
  ];

  return (
    <section className="batch-cost">
      <PageHeader title={text.title} description={`${date(report.from)} – ${date(report.to)}`} />
      <div className="batch-cost__controls">
        <SelectField
          label={text.recipeLabel}
          value={recipe}
          onChange={(value) => setRecipe(String(value))}
          options={[
            { value: ALL, label: text.allRecipes },
            ...report.recipes.map((r) => ({ value: r.id, label: r.name })),
          ]}
        />
        <SegmentedControl
          label={text.rangeLabel}
          value={range}
          onChange={(value) => {
            // A recipe of the old range can be absent from the new one.
            setRecipe(ALL);
            setRange(value as Range);
          }}
          options={(Object.keys(text.ranges) as Range[]).map((value) => ({
            value,
            label: text.ranges[value],
          }))}
        />
      </div>
      {report.batches.length === 0 ? (
        <StateView kind="empty" title={text.empty} />
      ) : (
        <>
          <div className="batch-cost__cards">
            <SummaryCard
              label={text.average}
              value={report.cost_per_l ? text.perLitre(money(report.cost_per_l, 2)) : '–'}
              description={
                report.volume_l
                  ? text.averageHint(litre.format(Number(report.volume_l)))
                  : undefined
              }
            />
            <SummaryCard
              label={text.total}
              value={report.total_cost ? money(report.total_cost, 0) : '–'}
              description={text.totalHint(counted.length)}
            />
            <SummaryCard
              label={text.outliers}
              value={String(outliers)}
              description={text.outlierHint(report.threshold_pct)}
            />
            <SummaryCard
              label={text.excluded}
              value={String(excluded)}
              description={excluded > 0 ? text.excludedHint : text.none}
            />
          </div>
          {points.length > 1 && (
            <div className="batch-cost__trend">
              <CostTrend points={points} series={series.map((r) => r.id)} title={text.chart} />
              <p className="batch-cost__muted">
                {text.chart} · {text.chartRange(extreme(Math.min), extreme(Math.max))}
              </p>
              <List className="batch-cost__legend">
                {series.map((r, order) => (
                  <ListItem key={r.id} data-series={(order % SERIES_COLORS) + 1}>
                    {r.name}
                  </ListItem>
                ))}
                {outliers > 0 && <ListItem data-outlier>{text.chartOutlier}</ListItem>}
              </List>
            </div>
          )}
          <DataTable
            aria-label={text.title}
            columns={columns}
            rows={[...report.batches].reverse().map((b) => ({ ...b, id: b.batch_id }))}
          />
          <p className="batch-cost__muted">{text.note}</p>
          {report.truncated && <p className="batch-cost__muted">{text.truncated}</p>}
        </>
      )}
    </section>
  );
}
