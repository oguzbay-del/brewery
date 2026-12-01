import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Callout, StateView } from '../kit';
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
import './inventory.css';

export interface InventoryLabels {
  inventory: string;
  lots: string;
  ingredients: string;
  ingredientDetail: string;
  loading: string;
  empty: string;
  error: string;
  unavailable: string;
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
  labels: InventoryLabels;
}

type LoadState<T> = { key: string; status: 'ready'; data: T } | { key: string; status: 'error' };

function useRead<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<LoadState<T> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, status: 'ready', data });
      },
      () => {
        if (!controller.signal.aborted) setState({ key, status: 'error' });
      },
    );
    return () => controller.abort();
  }, [key, load]);
  return state?.key === key ? state : null;
}

function ResultState({
  state,
  labels,
}: {
  state: 'loading' | 'error' | 'empty';
  labels: InventoryLabels;
}) {
  return <StateView kind={state} title={labels[state]} />;
}

function TotalsView({ workspaceId, labels }: { workspaceId: string; labels: InventoryLabels }) {
  const load = useCallback((signal: AbortSignal) => getTotals(workspaceId, signal), [workspaceId]);
  const result = useRead<Totals>(workspaceId, load);
  return (
    <section aria-label={labels.inventory}>
      <h2>{labels.inventory}</h2>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status === 'error' ? (
        <ResultState state="error" labels={labels} />
      ) : (
        <>
          {result.data.warnings
            .filter((warning) => warning.kind === 'negative_stock')
            .map((warning, index) => (
              <Callout
                key={`${warning.ingredient_id}-${warning.lot_id ?? ''}-${index}`}
                tone="warning"
                title={labels.negativeStock}
              >
                {warning.ingredient_name}: {warning.quantity}
              </Callout>
            ))}
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <ul>
              {result.data.items.map((item) => (
                <li key={`${item.ingredient_id}-${item.unit}`}>
                  {item.ingredient_name}: {item.quantity} {item.unit}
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
  const result = useRead<LotPage>(key, load);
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
      ) : result.status === 'error' ? (
        <ResultState state="error" labels={labels} />
      ) : (
        <>
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <ul>
              {result.data.items.map((lot) => (
                <li key={lot.id}>
                  {lot.ingredient_name} — {lot.lot_code}: {lot.quantity} {lot.unit}
                </li>
              ))}
            </ul>
          )}
          <Pagination
            labels={labels}
            next={result.data.next_cursor}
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
}: {
  workspaceId: string;
  ingredientId: string;
  labels: InventoryLabels;
}) {
  const load = useCallback(
    (signal: AbortSignal) => getIngredient(workspaceId, ingredientId, signal),
    [workspaceId, ingredientId],
  );
  const result = useRead<Ingredient>(ingredientId, load);
  return (
    <section aria-label={labels.ingredientDetail}>
      <h3>{labels.ingredientDetail}</h3>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status === 'error' ? (
        <ResultState state="error" labels={labels} />
      ) : (
        <dl>
          <dt>{labels.name}</dt>
          <dd>{result.data.name}</dd>
          <dt>{labels.kind}</dt>
          <dd>{result.data.kind}</dd>
          <dt>{labels.source}</dt>
          <dd>{result.data.source}</dd>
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
              <div key={field}>
                <dt>{label}</dt>
                <dd>{typeof value === 'boolean' ? (value ? labels.yes : labels.no) : value}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

function IngredientsView({
  workspaceId,
  labels,
}: {
  workspaceId: string;
  labels: InventoryLabels;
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
  const result = useRead<IngredientPage>(key, load);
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
          <input name="kind" />
        </label>
        <label>
          {labels.source}
          <input name="source" />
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
      ) : result.status === 'error' ? (
        <ResultState state="error" labels={labels} />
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
                  — {ingredient.kind}
                </li>
              ))}
            </ul>
          )}
          <Pagination
            labels={labels}
            next={result.data.next_cursor}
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
        <IngredientDetail workspaceId={workspaceId} ingredientId={selected} labels={labels} />
      )}
    </section>
  );
}

export function InventoryReadView({ workspaceId, canRead, labels }: InventoryReadViewProps) {
  if (!workspaceId || !canRead) return <StateView kind="empty" title={labels.unavailable} />;
  return (
    <div className="inventory-read-view" key={workspaceId}>
      <TotalsView workspaceId={workspaceId} labels={labels} />
      <LotsView workspaceId={workspaceId} labels={labels} />
      <IngredientsView workspaceId={workspaceId} labels={labels} />
    </div>
  );
}
