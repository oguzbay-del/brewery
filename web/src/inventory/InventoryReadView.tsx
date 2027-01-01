import { Fragment, useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { DeletedNotice, RecordDelete } from '../components/record/RecordDelete';
import { withUnit } from '../i18n/numbers';
import { ApiError } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Callout, StateView } from '../kit';
import { useModuleAccess } from '../modules/ModulesProvider';
import { lotTraceabilityHash, stockCorrectionHash } from '../shell/screenLinks';
import {
  deleteIngredient,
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
import { LotIngredientFilter } from './LotIngredientFilter';
import { HopProfile } from './HopProfile';
import { IngredientEdit } from './IngredientEdit';
import { IngredientUsage } from './IngredientUsage';
import './inventory.css';
import {
  DescList,
  Detail,
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  Term,
  TextLink,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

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
  /** `stock.move` with a writable stock module: shows the link to the stock correction (E31). */
  canCorrectStock?: boolean;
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
          <Button variant="secondary" type="button" onClick={retry}>
            {labels.retry}
          </Button>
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
      <Heading level={2}>{labels.inventory}</Heading>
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
                  {warning.ingredient_name}: {withUnit(amount(warning.quantity), total?.unit)}
                </Callout>
              );
            })}
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <List card>
              {result.data.items.map((item) => (
                <ListItem key={`${item.ingredient_id}-${item.unit}`}>
                  {item.ingredient_name}: {withUnit(amount(item.quantity), item.unit)}
                </ListItem>
              ))}
            </List>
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
      <Button variant="secondary" type="button" isDisabled={!previous} onClick={onPrevious}>
        {labels.previous}
      </Button>
      <Button
        variant="secondary"
        type="button"
        isDisabled={!next}
        onClick={() => {
          if (next) onNext(next);
        }}
      >
        {labels.next}
      </Button>
    </div>
  );
}

function LotsView({
  workspaceId,
  labels,
  canCorrect,
}: {
  workspaceId: string;
  labels: InventoryLabels;
  canCorrect: boolean;
}) {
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
      <Heading level={2} id={`${id}-title`}>
        {labels.lots}
      </Heading>
      <Form className="inventory-filters" onSubmit={apply}>
        <Label>
          {labels.search}
          <Input name="q" />
        </Label>
        <LotIngredientFilter workspaceId={workspaceId} allLabel={labels.all} />
        <Label>
          <Input name="negative" type="checkbox" />
          {labels.negativeOnly}
        </Label>
        <Label>
          {labels.sort}
          <SelectBox name="sort">
            <Option value="id">{labels.ascending}</Option>
            <Option value="-id">{labels.descending}</Option>
          </SelectBox>
        </Label>
        <Label>
          {labels.limit}
          <Input name="limit" type="number" min="1" max="200" defaultValue="50" required />
        </Label>
        <Button variant="secondary" type="submit">
          {labels.apply}
        </Button>
      </Form>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <>
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <List card>
              {result.data.items.map((lot) => (
                <ListItem key={lot.id}>
                  {lot.ingredient_name} — {lot.lot_code}: {withUnit(amount(lot.quantity), lot.unit)}
                  {showTrace && (
                    <>
                      {' '}
                      <TextLink
                        className="inventory-lot-link"
                        href={lotTraceabilityHash(lot.id, lot.lot_code)}
                      >
                        {translate('ui.inventory_links.trace', { lot: lot.lot_code })}
                      </TextLink>
                    </>
                  )}
                  {canCorrect && (
                    <>
                      {' '}
                      <TextLink className="inventory-lot-link" href={stockCorrectionHash(lot.id)}>
                        {translate('ui.stock_correction.open', { lot: lot.lot_code })}
                      </TextLink>
                    </>
                  )}
                </ListItem>
              ))}
            </List>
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
  onDeleted,
}: {
  workspaceId: string;
  ingredientId: string;
  labels: InventoryLabels;
  canEdit: boolean;
  onSaved: () => void;
  onDeleted: (name: string) => void;
}) {
  const load = useCallback(
    (signal: AbortSignal) => getIngredient(workspaceId, ingredientId, signal),
    [workspaceId, ingredientId],
  );
  const { result, retry } = useRead<Ingredient>(ingredientId, load);
  const amount = useAmountFormat();
  const [stale, setStale] = useState(false);
  const translate = useTranslate();
  return (
    <section className="inventory-detail" aria-label={labels.ingredientDetail}>
      <Heading level={3}>{labels.ingredientDetail}</Heading>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <DescList>
          <Term>{labels.name}</Term>
          <Detail>{result.data.name}</Detail>
          <Term>{labels.kind}</Term>
          <Detail>
            {enumLabel(result.data.kind, ingredientKinds, labels.kinds, labels.unknown)}
          </Detail>
          <Term>{labels.source}</Term>
          <Detail>
            {enumLabel(result.data.source, ingredientSources, labels.sources, labels.unknown)}
          </Detail>
          {result.data.manufacturer && (
            <>
              <Term>{labels.manufacturer}</Term>
              <Detail>{result.data.manufacturer}</Detail>
            </>
          )}
          {result.data.origin && (
            <>
              <Term>{labels.origin}</Term>
              <Detail>{result.data.origin}</Detail>
            </>
          )}
          {result.data.notes && (
            <>
              <Term>{labels.notes}</Term>
              <Detail>{result.data.notes}</Detail>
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
                <Term>{label}</Term>
                <Detail>
                  {typeof value === 'boolean'
                    ? value
                      ? labels.yes
                      : labels.no
                    : typeof value === 'number'
                      ? amount(value)
                      : value}
                </Detail>
              </Fragment>
            );
          })}
        </DescList>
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
          {canEdit && result.data.source === 'user' && !result.data.deleted_at && (
            <RecordDelete
              moduleId="core"
              name={result.data.name}
              body={translate('ui.record.body_restore')}
              remove={() => deleteIngredient(workspaceId, ingredientId, result.data.version)}
              onDeleted={() => onDeleted(result.data.name)}
              onStale={() => {
                setStale(true);
                retry();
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
  const [deletedName, setDeletedName] = useState<string | null>(null);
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
      <Heading level={2} id={`${id}-title`}>
        {labels.ingredients}
      </Heading>
      <Form className="inventory-filters" onSubmit={apply}>
        <Label>
          {labels.search}
          <Input name="q" />
        </Label>
        <Label>
          {labels.kind}
          <SelectBox name="kind">
            <Option value="">{labels.all}</Option>
            {ingredientKinds.map((kind) => (
              <Option key={kind} value={kind}>
                {labels.kinds[kind]}
              </Option>
            ))}
          </SelectBox>
        </Label>
        <Label>
          {labels.source}
          <SelectBox name="source">
            <Option value="">{labels.all}</Option>
            {ingredientSources.map((source) => (
              <Option key={source} value={source}>
                {labels.sources[source]}
              </Option>
            ))}
          </SelectBox>
        </Label>
        <Label>
          {labels.updatedSince}
          <Input
            name="updated_since"
            type="datetime-local"
            onChange={(event) => event.currentTarget.setCustomValidity('')}
          />
        </Label>
        <Label>
          <Input name="include_deleted" type="checkbox" />
          {labels.includeDeleted}
        </Label>
        <Label>
          {labels.sort}
          <SelectBox name="sort">
            <Option value="name">{labels.ascending}</Option>
            <Option value="-name">{labels.descending}</Option>
          </SelectBox>
        </Label>
        <Label>
          {labels.limit}
          <Input name="limit" type="number" min="1" max="200" defaultValue="50" required />
        </Label>
        <Button variant="secondary" type="submit">
          {labels.apply}
        </Button>
      </Form>
      {!result ? (
        <ResultState state="loading" labels={labels} />
      ) : result.status !== 'ready' ? (
        <ResultState state={result.status} labels={labels} retry={retry} />
      ) : (
        <>
          {result.data.items.length === 0 ? (
            <ResultState state="empty" labels={labels} />
          ) : (
            <List card>
              {result.data.items.map((ingredient) => (
                <ListItem key={ingredient.id}>
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => {
                      setSelected(ingredient.id);
                      setDeletedName(null);
                    }}
                    aria-label={`${labels.selectIngredient}: ${ingredient.name}`}
                  >
                    {ingredient.name}
                  </Button>{' '}
                  — {enumLabel(ingredient.kind, ingredientKinds, labels.kinds, labels.unknown)}
                </ListItem>
              ))}
            </List>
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
      {deletedName !== null && <DeletedNotice name={deletedName} />}
      {selected && (
        <IngredientDetail
          key={selected}
          workspaceId={workspaceId}
          ingredientId={selected}
          labels={labels}
          canEdit={canEdit}
          onSaved={retry}
          onDeleted={(name) => {
            setSelected(null);
            setDeletedName(name);
            retry();
          }}
        />
      )}
    </section>
  );
}

export function InventoryReadView({
  workspaceId,
  canRead,
  canEditIngredients = false,
  canCorrectStock = false,
  labels,
}: InventoryReadViewProps) {
  if (!workspaceId || !canRead) return <Callout tone="warning" title={labels.unavailable} />;
  return (
    <div className="inventory-read-view" key={workspaceId}>
      <TotalsView workspaceId={workspaceId} labels={labels} />
      <LotsView workspaceId={workspaceId} labels={labels} canCorrect={canCorrectStock} />
      <IngredientsView workspaceId={workspaceId} labels={labels} canEdit={canEditIngredients} />
    </div>
  );
}
