import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { getRecipe, getRecipeVersion } from '../../recipes/editor/api';
import { InspectorPanel } from '../../kit/InspectorPanel/InspectorPanel';
import { getStyleFit, type StyleFit } from '../e38/api';
import type { E02Text } from './text';
import { List, ListItem } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

/** The reader labels that the style range rows show. */
export interface StyleRangeLabels {
  originalGravity: string;
  finalGravity: string;
  bitterness: string;
  color: string;
  alcohol: string;
  formatNumber: (value: number) => string;
}

type StyleFitMetric = StyleFit['metrics'][number];

type RangeStatus = 'within' | 'below' | 'above' | 'unknown';

/** Specific gravity values show three decimals, so that 1.06 and 1.060 read the same. */
const SG_METRICS: ReadonlySet<string> = new Set(['og', 'fg']);

function rangeStatus(metric: StyleFitMetric): RangeStatus {
  switch (metric.status) {
    case 'within':
    case 'below':
    case 'above':
      return metric.status;
    default:
      return 'unknown';
  }
}

/** The application locale. Intl never gets an empty locale. */
function appLocale(): string {
  return document.documentElement.lang || 'en';
}

function sgNumberFormat(): Intl.NumberFormat {
  return new Intl.NumberFormat(appLocale(), {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function metricNumber(
  metric: StyleFitMetric,
  value: number,
  labels: StyleRangeLabels,
  sg: Intl.NumberFormat,
): string {
  return SG_METRICS.has(metric.key) ? sg.format(value) : labels.formatNumber(value);
}

function metricLabel(metric: StyleFitMetric, labels: StyleRangeLabels, text: E02Text): string {
  switch (metric.key) {
    case 'og':
      return labels.originalGravity;
    case 'fg':
      return labels.finalGravity;
    case 'abv':
      return labels.alcohol;
    case 'ibu':
      return labels.bitterness;
    case 'srm':
      return labels.color;
    case 'mash_ph':
      return text.styleMetricPh;
    default:
      return metric.key;
  }
}

function statusWord(status: RangeStatus, text: E02Text): string {
  switch (status) {
    case 'within':
      return text.styleWithin;
    case 'below':
      return text.styleBelow;
    case 'above':
      return text.styleAbove;
    default:
      return text.styleUnknown;
  }
}

function OutOfRangeIcon() {
  return (
    <svg className="e02__style-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 1.75 14.5 13.5H1.5L8 1.75Z" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 6v3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
    </svg>
  );
}

interface StyleRangeRowProps {
  metric: StyleFitMetric;
  labels: StyleRangeLabels;
  text: E02Text;
}

function StyleRangeRow({ metric, labels, text }: StyleRangeRowProps) {
  const status = rangeStatus(metric);
  const outOfRange = status === 'below' || status === 'above';
  const sg = sgNumberFormat();
  const value = metricNumber(metric, metric.value, labels, sg);
  const min = metricNumber(metric, metric.min, labels, sg);
  const max = metricNumber(metric, metric.max, labels, sg);
  return (
    <ListItem className="e02__style-row" data-status={status}>
      <div className="e02__style-head">
        <span className="e02__style-name">{metricLabel(metric, labels, text)}</span>
        <span className="e02__style-value">{value}</span>
      </div>
      <div className="e02__style-meta">
        <span className="e02__style-range">
          {min}–{max}
        </span>
        <span className="e02__style-status">
          {outOfRange && <OutOfRangeIcon />}
          {statusWord(status, text)}
        </span>
      </div>
    </ListItem>
  );
}

/** A response with no metric list is unreadable: the screen shows the error state. */
function isStyleFit(value: unknown): value is StyleFit {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { metrics?: unknown }).metrics)
  );
}

type StyleFitState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'no-style' }
  | { kind: 'ready'; fit: StyleFit };

export interface StyleRangesProps {
  workspaceId: string;
  recipeId: string;
  /**
   * Changes when the open version, its version number or a saved calculation changes. The panel
   * then requests the style fit again, so it does not keep old values after a draft save.
   */
  refreshKey: string;
  text: E02Text;
  labels: StyleRangeLabels;
  /** `persistent` shows the ranges in place; `sheet` opens them from a button. */
  mode?: 'sheet' | 'persistent';
}

/**
 * The style of the version that the server compares: the published version, or the draft if there
 * is no published version. `style-fit` needs that style in its `style_id` query.
 */
async function loadStyleFit(
  workspaceId: string,
  recipeId: string,
  signal: AbortSignal,
): Promise<StyleFitState> {
  const recipe = await getRecipe(workspaceId, recipeId, signal);
  const versionId = recipe.approved_version_id ?? recipe.draft_version_id;
  if (!versionId) return { kind: 'no-style' };
  const version = await getRecipeVersion(workspaceId, versionId, signal);
  if (!version.style_id) return { kind: 'no-style' };
  const fit: unknown = await getStyleFit(workspaceId, recipeId, version.style_id, signal);
  return isStyleFit(fit) ? { kind: 'ready', fit } : { kind: 'failed' };
}

/**
 * Style ranges of the recipe (E02, web). The server compares the stored calculation of the recipe
 * with the ranges of the style; the client shows the values, the ranges and the status words.
 */
export function StyleRanges({
  workspaceId,
  recipeId,
  refreshKey,
  text,
  labels,
  mode = 'sheet',
}: StyleRangesProps) {
  const [token, setToken] = useState(0);
  const [state, setState] = useState<{ key: string; fit: StyleFitState } | null>(null);
  const key = JSON.stringify([workspaceId, recipeId, refreshKey, token]);

  useEffect(() => {
    const controller = new AbortController();
    const requestKey = JSON.stringify([workspaceId, recipeId, refreshKey, token]);
    const done = (fit: StyleFitState) => {
      if (!controller.signal.aborted) setState({ key: requestKey, fit });
    };
    loadStyleFit(workspaceId, recipeId, controller.signal).then(done, (error: unknown) => {
      // `not_found`: the style is gone or changed, or the recipe has no stored calculation. The screen then shows the empty state, not an error.
      if (error instanceof ApiError && error.status === 404) {
        done({ kind: 'no-style' });
        return;
      }
      done({ kind: 'failed' });
    });
    return () => controller.abort();
  }, [recipeId, refreshKey, token, workspaceId]);

  const current: StyleFitState = state?.key === key ? state.fit : { kind: 'loading' };

  return (
    <InspectorPanel
      mode={mode}
      title={text.styleRangesHeading}
      triggerLabel={text.styleRangesTrigger}
      closeLabel={text.styleRangesClose}
    >
      {current.kind === 'loading' && <p role="status">{text.styleRangesLoading}</p>}
      {current.kind === 'failed' && (
        <div role="alert" className="e02__retry">
          <p>{text.styleRangesFailed}</p>
          <Button variant="secondary" type="button" onClick={() => setToken((value) => value + 1)}>
            {text.retry}
          </Button>
        </div>
      )}
      {current.kind === 'no-style' && <p>{text.styleRangesNoStyle}</p>}
      {current.kind === 'ready' &&
        (current.fit.metrics.length === 0 ? (
          <p>{text.styleRangesEmpty}</p>
        ) : (
          <List className="e02__style-list">
            {current.fit.metrics.map((metric) => (
              <StyleRangeRow key={metric.key} metric={metric} labels={labels} text={text} />
            ))}
          </List>
        ))}
    </InspectorPanel>
  );
}
