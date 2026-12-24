import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { E18Screen, type E18DiffRow, type E18ScreenState } from './E18Screen';
import { compareRecipeVersions, type CompareFieldDiff, type RecipeCompare } from './api';
import { e18Text, type E18Text } from './text';

export interface E18RouteProps {
  workspaceId: string;
  versionId: string;
  otherVersionId: string;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; data: RecipeCompare }
  | { kind: 'failed'; status: number | null };

function show(value: unknown, text: E18Text): string {
  if (value === undefined || value === null) return text.absent;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Display precision of the calculation summary: gravity has three decimals, the rest one. */
const SUMMARY_PRECISION: Partial<Record<string, Intl.NumberFormatOptions>> = {
  og_sg: { minimumFractionDigits: 3, maximumFractionDigits: 3 },
  fg_sg: { minimumFractionDigits: 3, maximumFractionDigits: 3 },
  abv_pct: { maximumFractionDigits: 1 },
  ibu: { maximumFractionDigits: 1 },
  color_srm: { maximumFractionDigits: 1 },
  est_cells_ml: { maximumFractionDigits: 1 },
  honey_pct: { maximumFractionDigits: 1 },
};
/** A numeric field without its own entry. */
const DEFAULT_PRECISION: Intl.NumberFormatOptions = { maximumFractionDigits: 2 };

/** Both sides in the precision of the field; up to three decimals when they look equal. */
function summaryValues(diff: CompareFieldDiff, numberLocale: string): [unknown, unknown] {
  const options = SUMMARY_PRECISION[diff.field] ?? DEFAULT_PRECISION;
  const format = (value: unknown, used: Intl.NumberFormatOptions) =>
    typeof value === 'number' ? new Intl.NumberFormat(numberLocale, used).format(value) : value;
  const a = format(diff.a, options);
  const b = format(diff.b, options);
  if (typeof diff.a !== 'number' || typeof diff.b !== 'number' || a !== b) return [a, b];
  const finer = { ...options, maximumFractionDigits: 3 };
  return [format(diff.a, finer), format(diff.b, finer)];
}

function summaryRows(diffs: CompareFieldDiff[], text: E18Text, numberLocale: string): E18DiffRow[] {
  return diffs.flatMap((diff) => {
    const [a, b] = summaryValues(diff, numberLocale);
    const shown = { field: diff.field, a, b };
    return fieldRows('summary', [shown], text, (field) => text.summary[field] ?? field);
  });
}

function fieldRows(
  prefix: string,
  diffs: CompareFieldDiff[],
  text: E18Text,
  label: (field: string) => string,
): E18DiffRow[] {
  return diffs.map((diff) => ({
    id: `${prefix}:${diff.field}`,
    field: label(diff.field),
    left: show(diff.a, text),
    right: show(diff.b, text),
    changed: true,
  }));
}

export function mapRows(data: RecipeCompare, text: E18Text, numberLocale: string): E18DiffRow[] {
  const rows = [
    ...fieldRows('field', data.fields ?? [], text, (field) => field),
    ...summaryRows(data.summary ?? [], text, numberLocale),
  ];
  for (const [section, diff] of Object.entries(data.lines ?? {})) {
    for (const line of diff.added) {
      const name = String(line.name ?? line.agent ?? '');
      rows.push({
        id: `${section}:added:${name}:${rows.length}`,
        field: `${section}/${name}`,
        left: text.absent,
        right: text.added,
        changed: true,
      });
    }
    for (const line of diff.removed) {
      const name = String(line.name ?? line.agent ?? '');
      rows.push({
        id: `${section}:removed:${name}:${rows.length}`,
        field: `${section}/${name}`,
        left: text.removed,
        right: text.absent,
        changed: true,
      });
    }
    for (const line of diff.changed) {
      rows.push(
        ...fieldRows(
          `${section}:${line.key}`,
          line.fields,
          text,
          (field) => `${line.key}/${field}`,
        ),
      );
    }
  }
  return rows;
}

export function E18Route(props: E18RouteProps) {
  return (
    <E18RouteContent
      key={JSON.stringify([props.workspaceId, props.versionId, props.otherVersionId])}
      {...props}
    />
  );
}

function E18RouteContent({ workspaceId, versionId, otherVersionId }: E18RouteProps) {
  const text = e18Text();
  const numberLocale = useTranslate()('ui.recipe_reader.number_locale');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    compareRecipeVersions(workspaceId, versionId, otherVersionId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'ready', data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [workspaceId, versionId, otherVersionId, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const rows = useMemo(
    () => (load.kind === 'ready' ? mapRows(load.data, text, numberLocale) : []),
    [load, text, numberLocale],
  );

  let state: E18ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'failed') {
    const action = (
      <button type="button" onClick={retry}>
        {text.retry}
      </button>
    );
    if (load.status === 403) state = { kind: 'forbidden', title: text.forbiddenTitle };
    else if (load.status === 404) state = { kind: 'error', title: text.notFoundTitle };
    else state = { kind: 'error', title: text.errorTitle, action };
  }

  const left = load.kind === 'ready' ? load.data.a.number : '';
  const right = load.kind === 'ready' ? load.data.b.number : '';

  return (
    <E18Screen
      title={text.title}
      description={text.description}
      state={state}
      leftTitle={`${text.versionPrefix} ${left}`}
      rightTitle={`${text.versionPrefix} ${right}`}
      fieldHeader={text.field}
      changedLabel={text.changed}
      unchangedLabel={text.unchanged}
      tableLabel={text.table}
      changedCountLabel={text.changedCount}
      rows={rows}
      emptyTitle={text.empty}
    />
  );
}
