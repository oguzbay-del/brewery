import { Fragment, useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Callout, StateView } from '../kit';
import { useModuleAccess } from '../modules/ModulesProvider';
import { lotTraceabilityHash } from '../shell/screenLinks';
import {
  getIngredient,
  getTotals,
  listIngredients,
  listLots,
  type Ingredient,
  type IngredientPage,
  type IngredientQuery,
  type LotPage,
  type LotQuery,
  type Totals,
} from './api';
import { HopProfile } from './HopProfile';
import { IngredientEdit } from './IngredientEdit';
import { IngredientUsage } from './IngredientUsage';
import './inventory.css';

type IngredientKind = 'fermentable' | 'hop' | 'yeast' | 'misc';
type IngredientSource = 'library' | 'user';
const ingredientKinds: IngredientKind[] = ['fermentable', 'hop', 'yeast', 'misc'];
const ingredientSources: IngredientSource[] = ['library', 'user'];

export interface InventoryLabels {
  inventory: string;
  lots: string;
  ingredients: string;
  ingredientDetail: string;
  loading: string;
  empty: string;
  error: string;
  unavailable: string;
  denied: string;
  notFound?: string;
  retry: string;
  all: string;
  unknown: string;
  kinds: Record<IngredientKind, string>;
  sources: Record<IngredientSource, string>;
  negativeStock: string;
  search: string;
  ingredientId: string;
  negativeOnly: string;
  kind: string;
  source: string;
  updatedSince: string;
  invalidDate: string;
  includeDeleted: string;
  sort: string;
  ascending: string;
  descending: string;
  limit: string;
  apply: string;
  next: string;
  previous: string;
  name: string;
  quantity: string;
  unit: string;
  lotCode: string;
  manufacturer: string;
  origin: string;
  notes: string;
  selectIngredient: string;
  yes: string;
  no: string;
  detailFields: Partial<
    Record<
      | 'color_srm'
      | 'diastatic_power_lintner'
      | 'grain_type'
      | 'ibu_l_per_kg'
      | 'max_in_batch_pct'
      | 'moisture_pct'
      | 'not_fermentable'
      | 'protein_pct'
      | 'yield_pct'
      | 'alpha_pct'
      | 'beta_pct'
      | 'form'
      | 'hsi_pct'
      | 'default_usage'
      | 'is_liquid'
      | 'misc_kind'
      | 'cells_per_ml_billion'
      | 'dry_pitch_rate_g_per_hl'
      | 'flocculation'
      | 'max_attenuation_pct'
      | 'max_temp_c'
      | 'min_attenuation_pct'
      | 'min_temp_c'
      | 'tolerance_abv_pct'
      | 'total_cells_billion',
      string
    >
  >;
}

export interface InventoryReadViewProps {
  workspaceId: string | null;
  canRead: boolean;
  /** `recipe.edit` with a writable core module: the server rule for ingredient changes. */
  canEditIngredients?: boolean;
  labels: InventoryLabels;
}

type LoadState<T> =
  | { key: string; status: 'ready'; data: T }
  | { key: string; status: 'error' | 'denied' | 'not_found' };

type ResultStatus = 'loading' | 'error' | 'empty' | 'denied' | 'not_found';

function useRead<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<LoadState<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([key, attempt]);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key: requestKey, status: 'ready', data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            key: requestKey,
            status:
              error instanceof ApiError && error.status === 403
                ? 'denied'
                : error instanceof ApiError && error.status === 404
                  ? 'not_found'
                  : 'error',
          });
        }
      },
    );
    return () => controller.abort();
  }, [requestKey, load]);
  return {
    result: state?.key === requestKey ? state : null,
    retry: () => setAttempt((value) => value + 1),
  };
}

function ResultState({
  state,
  labels,
  retry,
}: {
  state: ResultStatus;
  labels: InventoryLabels;
  retry?: () => void;
}) {
  const title = state === 'not_found' ? (labels.notFound ?? labels.unknown) : labels[state];
  return (
    <StateView
      kind={state === 'denied' ? 'error' : state === 'not_found' ? 'empty' : state}
      title={title}
      action={
        retry && (
          <button type="button" onClick={retry}>
            {labels.retry}
          </button>
        )
      }
    />
  );
}

function enumLabel<T extends string>(
  value: string,
  options: readonly T[],
  translations: Record<T, string>,
  fallback: string,
): string {
  const match = options.find((option) => option === value);
  return match === undefined ? fallback : translations[match];
}

function useAmountFormat(): (value: number) => string {
  const locale = useLocale();
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  return (value) => format.format(value);
}

function TotalsView({ workspaceId, labels }: { workspaceId: string; labels: InventoryLabels }) {
  const load = useCallback((signal: AbortSignal) => getTotals(workspaceId, signal), [workspaceId]);
  const { result, retry } = useRead<Totals>(workspaceId, load);
  const amount = useAmountFormat();
  return (
    <section aria-label={labels.inventory}>
      <h2>{labels.inventory}</h2>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <>
          {result.data.warnings
            .filter((warning) => warning.kind === 'negative_stock')
            .map((warning, index) => {
              // A warning has no unit. The server makes it from the total row with this amount.
              const total = result.data.items.find(
                (item) =>
                  item.ingredient_id === warning.ingredient_id &&
                  item.quantity === warning.quantity,
              );
              return (
                <Callout
                  key={`${warning.ingredient_id}-${warning.lot_id ?? ''}-${index}`}
                  tone="warning"
                  title={labels.negativeStock}
                >
                  {warning.ingredient_name}: {amount(warning.quantity)} {total?.unit}
                </Callout>
              );
            })}
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <ul>
              {result.data.items.map((item) => (
                <li key={`${item.ingredient_id}-${item.unit}`}>
                  {item.ingredient_name}: {amount(item.quantity)} {item.unit}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Pagination({
  next,
  previous,
  onNext,
  onPrevious,
  labels,
}: {
  next?: string | null;
  previous: boolean;
  onNext: (cursor: string) => void;
  onPrevious: () => void;
  labels: InventoryLabels;
}) {
  return (
    <div className="inventory-pagination">
      <button type="button" disabled={!previous} onClick={onPrevious}>
        {labels.previous}
      </button>
      <button
        type="button"
        disabled={!next}
        onClick={() => {
          if (next) onNext(next);
        }}
      >
        {labels.next}
      </button>
    </div>
  );
}

function LotsView({ workspaceId, labels }: { workspaceId: string; labels: InventoryLabels }) {
  const id = useId();
  const [query, setQuery] = useState<LotQuery>({});
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const key = JSON.stringify(query);
  const load = useCallback(
    (signal: AbortSignal) => listLots(workspaceId, JSON.parse(key) as LotQuery, signal),
    [workspaceId, key],
  );
  const { result, retry } = useRead<LotPage>(key, load);
  const amount = useAmountFormat();
  const translate = useTranslate();
  // The traceability route belongs to the production module.
  const production = useModuleAccess('production');
  const showTrace = production !== 'off' && production !== 'loading';
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setHistory([]);
    setQuery({
      q: String(data.get('q') ?? ''),
      ingredient_id: String(data.get('ingredient_id') ?? ''),
      negative: data.has('negative') ? true : undefined,
      sort: String(data.get('sort') ?? ''),
      limit: Number(data.get('limit')),
    });
    retry();
  }
  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{labels.lots}</h2>
      <form className="inventory-filters" onSubmit={apply}>
        <label>
          {labels.search}
          <input name="q" />
        </label>
        <label>
          {labels.ingredientId}
          <input name="ingredient_id" />
        </label>
        <label>
          <input name="negative" type="checkbox" />
          {labels.negativeOnly}
        </label>
        <label>
          {labels.sort}
          <select name="sort">
            <option value="id">{labels.ascending}</option>
            <option value="-id">{labels.descending}</option>
          </select>
        </label>
        <label>
          {labels.limit}
          <input name="limit" type="number" min="1" max="200" defaultValue="50" required />
        </label>
        <button type="submit">{labels.apply}</button>
      </form>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <>
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <ul>
              {result.data.items.map((lot) => (
                <li key={lot.id}>
                  {lot.ingredient_name} — {lot.lot_code}: {amount(lot.quantity)} {lot.unit}
                  {showTrace && (
                    <>
                      {' '}
                      <a
                        className="inventory-lot-link"
                        href={lotTraceabilityHash(lot.id, lot.lot_code)}
                      >
                        {translate('ui.inventory_links.trace', { lot: lot.lot_code })}
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Pagination
            labels={labels}
            next={
              result.data.next_cursor === query.cursor ||
              history.includes(result.data.next_cursor ?? undefined)
                ? null
                : result.data.next_cursor
            }
            previous={history.length > 0}
            onNext={(cursor) => {
              setHistory([...history, query.cursor]);
              setQuery({ ...query, cursor });
            }}
            onPrevious={() => {
              setQuery({ ...query, cursor: history[history.length - 1] });
              setHistory(history.slice(0, -1));
            }}
          />
        </>
      )}
    </section>
  );
}

function IngredientDetail({
  workspaceId,
  ingredientId,
  labels,
  canEdit,
  onSaved,
}: {
  workspaceId: string;
  ingredientId: string;
  labels: InventoryLabels;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const load = useCallback(
    (signal: AbortSignal) => getIngredient(workspaceId, ingredientId, signal),
    [workspaceId, ingredientId],
  );
  const { result, retry } = useRead<Ingredient>(ingredientId, load);
  const amount = useAmountFormat();
  const [stale, setStale] = useState(false);
  return (
    <section className="inventory-detail" aria-label={labels.ingredientDetail}>
      <h3>{labels.ingredientDetail}</h3>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <dl>
          <dt>{labels.name}</dt>
          <dd>{result.data.name}</dd>
          <dt>{labels.kind}</dt>
          <dd>{enumLabel(result.data.kind, ingredientKinds, labels.kinds, labels.unknown)}</dd>
          <dt>{labels.source}</dt>
          <dd>
            {enumLabel(result.data.source, ingredientSources, labels.sources, labels.unknown)}
          </dd>
          {result.data.manufacturer && (
            <>
              <dt>{labels.manufacturer}</dt>
              <dd>{result.data.manufacturer}</dd>
            </>
          )}
          {result.data.origin && (
            <>
              <dt>{labels.origin}</dt>
              <dd>{result.data.origin}</dd>
            </>
          )}
          {result.data.notes && (
            <>
              <dt>{labels.notes}</dt>
              <dd>{result.data.notes}</dd>
            </>
          )}
          {Object.entries(labels.detailFields).map(([field, label]) => {
            const value: unknown = result.data.detail[field];
            if (value === null || value === undefined || !label) return null;
            if (
              typeof value !== 'string' &&
              typeof value !== 'number' &&
              typeof value !== 'boolean'
            )
              return null;
            return (
              <Fragment key={field}>
                <dt>{label}</dt>
                <dd>
                  {typeof value === 'boolean'
                    ? value
                      ? labels.yes
                      : labels.no
                    : typeof value === 'number'
                      ? amount(value)
                      : value}
                </dd>
              </Fragment>
            );
          })}
        </dl>
      )}
      {result?.status === 'ready' && (
        <>
          {canEdit && (
            <IngredientEdit
              workspaceId={workspaceId}
              ingredient={result.data}
              stale={stale}
              onReload={(saved) => {
                setStale(!saved);
                retry();
                if (saved) onSaved();
              }}
            />
          )}
          {result.data.kind === 'hop' && <HopProfile detail={result.data.detail} />}
          <IngredientUsage
            workspaceId={workspaceId}
            ingredientId={ingredientId}
            kind={result.data.kind}
          />
        </>
      )}
    </section>
  );
}

function IngredientsView({
  workspaceId,
  labels,
  canEdit,
}: {
  workspaceId: string;
  labels: InventoryLabels;
  canEdit: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState<IngredientQuery>({});
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const key = JSON.stringify(query);
  const load = useCallback(
    (signal: AbortSignal) =>
      listIngredients(workspaceId, JSON.parse(key) as IngredientQuery, signal),
    [workspaceId, key],
  );
  const { result, retry } = useRead<IngredientPage>(key, load);
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const dateInput = event.currentTarget.elements.namedItem('updated_since') as HTMLInputElement;
    const date = dateInput.value ? new Date(dateInput.value) : null;
    if (date && Number.isNaN(date.getTime())) {
      dateInput.setCustomValidity(labels.invalidDate);
      dateInput.reportValidity();
      return;
    }
    setHistory([]);
    setSelected(null);
    setQuery({
      q: String(data.get('q') ?? ''),
      kind: String(data.get('kind') ?? ''),
      source: String(data.get('source') ?? ''),
      updated_since: date?.toISOString(),
      include_deleted: data.has('include_deleted') ? true : undefined,
      sort: String(data.get('sort') ?? ''),
      limit: Number(data.get('limit')),
    });
    retry();
  }
  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{labels.ingredients}</h2>
      <form className="inventory-filters" onSubmit={apply}>
        <label>
          {labels.search}
          <input name="q" />
        </label>
        <label>
          {labels.kind}
          <select name="kind">
            <option value="">{labels.all}</option>
            {ingredientKinds.map((kind) => (
              <option key={kind} value={kind}>
                {labels.kinds[kind]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {labels.source}
          <select name="source">
            <option value="">{labels.all}</option>
            {ingredientSources.map((source) => (
              <option key={source} value={source}>
                {labels.sources[source]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {labels.updatedSince}
          <input
            name="updated_since"
            type="datetime-local"
            onChange={(event) => event.currentTarget.setCustomValidity('')}
          />
        </label>
        <label>
          <input name="include_deleted" type="checkbox" />
          {labels.includeDeleted}
        </label>
        <label>
          {labels.sort}
          <select name="sort">
            <option value="name">{labels.ascending}</option>
            <option value="-name">{labels.descending}</option>
          </select>
        </label>
        <label>
          {labels.limit}
          <input name="limit" type="number" min="1" max="200" defaultValue="50" required />
        </label>
        <button type="submit">{labels.apply}</button>
      </form>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <>
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <ul>
              {result.data.items.map((ingredient) => (
                <li key={ingredient.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(ingredient.id)}
                    aria-label={`${labels.selectIngredient}: ${ingredient.name}`}
                  >
                    {ingredient.name}
                  </button>{' '}
                  — {enumLabel(ingredient.kind, ingredientKinds, labels.kinds, labels.unknown)}
                </li>
              ))}
            </ul>
          )}
          <Pagination
            labels={labels}
            next={
              result.data.next_cursor === query.cursor ||
              history.includes(result.data.next_cursor ?? undefined)
                ? null
                : result.data.next_cursor
            }
            previous={history.length > 0}
            onNext={(cursor) => {
              setSelected(null);
              setHistory([...history, query.cursor]);
              setQuery({ ...query, cursor });
            }}
            onPrevious={() => {
              setSelected(null);
              setQuery({ ...query, cursor: history[history.length - 1] });
              setHistory(history.slice(0, -1));
            }}
          />
        </>
      )}
      {selected && (
        <IngredientDetail
          key={selected}
          workspaceId={workspaceId}
          ingredientId={selected}
          labels={labels}
          canEdit={canEdit}
          onSaved={retry}
        />
      )}
    </section>
  );
}

export function InventoryReadView({
  workspaceId,
  canRead,
  canEditIngredients = false,
  labels,
}: InventoryReadViewProps) {
  if (!workspaceId || !canRead) return <Callout tone="warning" title={labels.unavailable} />;
  return (
    <div className="inventory-read-view" key={workspaceId}>
      <TotalsView workspaceId={workspaceId} labels={labels} />
      <LotsView workspaceId={workspaceId} labels={labels} />
      <IngredientsView workspaceId={workspaceId} labels={labels} canEdit={canEditIngredients} />
    </div>
  );
}
