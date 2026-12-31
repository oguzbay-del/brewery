import { useCallback, useState } from 'react';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { formatDay } from '../i18n/dates';
import { listIngredients } from '../inventory/api';
import {
  Button,
  Checkbox,
  ComboBox,
  DataTable,
  FieldGroup,
  NumberField,
  SelectField,
  StateView,
  TextField,
} from '../kit';
import { Heading } from '../kit/Elements/Elements';
import {
  createItem,
  listItemPrices,
  listItems,
  readAll,
  updateItem,
  type CardQuery,
  type NewPurchaseItem,
  type PurchaseItem,
} from './api';
import { CardScreen, type CardFormProps } from './CardScreen';
import { useLoad, useSubmit } from './hooks';
import { FormFrame, LoadState } from './parts';
import {
  amount,
  changedFields,
  invalid,
  money,
  optional,
  unitName,
  withCurrent,
  type TradeAccess,
} from './support';

/** The stock units, and `g` and `ml`, which the server books as kg and L. */
const BASE_UNITS = ['kg', 'g', 'l', 'ml', 'count'];

interface UnitDraft {
  key: number;
  unit: string;
  factor: number;
  isDefault: boolean;
}

function bodyOf(card: PurchaseItem): Required<NewPurchaseItem> {
  return {
    code: card.code,
    name: card.name,
    category: card.category ?? null,
    ingredient_id: card.ingredient_id ?? null,
    base_unit: card.base_unit,
    min_stock: card.min_stock,
    active: card.active,
    notes: card.notes ?? null,
    units: card.units.map((unit) => ({
      unit: unit.unit,
      factor: unit.factor,
      is_purchase_default: unit.is_purchase_default ?? false,
    })),
  };
}

function ItemForm({
  workspaceId,
  card,
  onSaved,
  onCancel,
  onStale,
}: CardFormProps<PurchaseItem> & { workspaceId: string }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const ingredients = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listIngredients(workspaceId, { limit: 200, cursor }, signal)),
      [workspaceId],
    ),
  );
  const [code, setCode] = useState(card?.code ?? '');
  const [name, setName] = useState(card?.name ?? '');
  const [category, setCategory] = useState(card?.category ?? '');
  const [ingredient, setIngredient] = useState<string | null>(card?.ingredient_id ?? null);
  const [baseUnit, setBaseUnit] = useState(card?.base_unit ?? 'kg');
  const [minStock, setMinStock] = useState(card?.min_stock ?? 0);
  const [active, setActive] = useState(card?.active ?? true);
  const [notes, setNotes] = useState(card?.notes ?? '');
  const [units, setUnits] = useState<UnitDraft[]>(() =>
    (card?.units ?? []).map((unit, index) => ({
      key: index,
      unit: unit.unit,
      factor: unit.factor,
      isDefault: unit.is_purchase_default ?? false,
    })),
  );

  // The form needs the ingredient names, so that it does not drop the link of a card.
  if (ingredients.status !== 'ready') return <LoadState load={ingredients} />;

  const change = (key: number, next: Partial<UnitDraft>) =>
    setUnits((now) => now.map((unit) => (unit.key === key ? { ...unit, ...next } : unit)));

  const send = () => {
    const body: NewPurchaseItem = {
      code: code.trim(),
      name: name.trim(),
      category: optional(category),
      ingredient_id: ingredient,
      base_unit: baseUnit,
      min_stock: Number.isNaN(minStock) ? 0 : minStock,
      active,
      notes: optional(notes),
      units: units.map((unit) => ({
        unit: unit.unit.trim(),
        factor: unit.factor,
        is_purchase_default: unit.isDefault,
      })),
    };
    void submit.save(
      () =>
        card
          ? updateItem(workspaceId, card, changedFields(bodyOf(card), body))
          : createItem(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(card ? 'ui.purchasing.edit_item' : 'ui.purchasing.new_item')}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.code')}
        value={code}
        onChange={setCode}
        maxLength={100}
        isRequired
        {...invalid(error, '/code', t)}
      />
      <TextField
        label={t('ui.purchasing.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <TextField
        label={t('ui.purchasing.category')}
        value={category}
        onChange={setCategory}
        maxLength={100}
      />
      <ComboBox
        label={t('ui.purchasing.ingredient')}
        description={t('ui.purchasing.ingredient_hint')}
        toggleLabel={t('ui.purchasing.open_list')}
        emptyLabel={t('ui.purchasing.no_match')}
        value={ingredient}
        onChange={setIngredient}
        options={withCurrent(
          ingredients.data.map((item) => ({ value: item.id, label: item.name })),
          ingredient ?? '',
          t('ui.purchasing.selected_record'),
        )}
        {...invalid(error, '/ingredient_id', t)}
      />
      <SelectField
        label={t('ui.purchasing.base_unit')}
        value={baseUnit}
        onChange={setBaseUnit}
        options={withCurrent(
          BASE_UNITS.map((unit) => ({ value: unit, label: unitName(unit, t) })),
          baseUnit,
          baseUnit,
        )}
      />
      <NumberField
        label={t('ui.purchasing.min_stock')}
        unit={unitName(baseUnit, t)}
        minValue={0}
        value={minStock}
        onChange={setMinStock}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...invalid(error, '/min_stock', t)}
      />
      {units.map((unit, index) => (
        <FieldGroup
          key={unit.key}
          legend={t('ui.purchasing.unit_named', { n: index + 1 })}
          description={t('ui.purchasing.unit_hint', { base: unitName(baseUnit, t) })}
        >
          <TextField
            label={t('ui.purchasing.unit')}
            value={unit.unit}
            onChange={(value) => change(unit.key, { unit: value })}
            maxLength={20}
            isRequired
            {...invalid(error, `/units/${index}/unit`, t)}
          />
          <NumberField
            label={t('ui.purchasing.unit_factor')}
            unit={unitName(baseUnit, t)}
            minValue={0}
            isRequired
            value={unit.factor}
            onChange={(value) => change(unit.key, { factor: value })}
            formatOptions={{ maximumFractionDigits: 6 }}
            {...invalid(error, `/units/${index}/factor`, t)}
          />
          <Checkbox
            label={t('ui.purchasing.unit_default')}
            isSelected={unit.isDefault}
            onChange={(isDefault) =>
              // At most one unit is the default.
              setUnits((now) =>
                now.map((other) => ({
                  ...other,
                  isDefault: other.key === unit.key ? isDefault : other.isDefault && !isDefault,
                })),
              )
            }
          />
          <Button
            variant="secondary"
            onPress={() => setUnits((now) => now.filter((other) => other.key !== unit.key))}
          >
            {t('ui.purchasing.remove_unit')}
          </Button>
        </FieldGroup>
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setUnits((now) => [
              ...now,
              {
                key: Math.max(-1, ...now.map((unit) => unit.key)) + 1,
                unit: '',
                factor: Number.NaN,
                isDefault: false,
              },
            ])
          }
        >
          {t('ui.purchasing.add_unit')}
        </Button>
      </div>
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      <Checkbox label={t('ui.purchasing.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

/** Today's price of each supplier for one item, lowest first. The server gives the order. */
function ItemPrices({ workspaceId, item }: { workspaceId: string; item: PurchaseItem }) {
  const t = useTranslate();
  const locale = useLocale();
  const prices = useLoad(
    useCallback(
      (signal: AbortSignal) => listItemPrices(workspaceId, item.id, signal),
      [workspaceId, item.id],
    ),
  );
  const title = t('ui.purchasing.compare_prices_named', { name: item.name });
  return (
    <section className="trade-section">
      <Heading level={2}>{title}</Heading>
      {prices.status !== 'ready' ? (
        <LoadState load={prices} />
      ) : (
        <DataTable
          aria-label={title}
          rows={prices.data}
          emptyState={<StateView kind="empty" title={t('ui.purchasing.empty_prices')} />}
          columns={[
            {
              id: 'supplier',
              header: t('ui.purchasing.supplier'),
              isRowHeader: true,
              render: (price) => price.supplier_name,
            },
            {
              id: 'price',
              header: t('ui.purchasing.price_per_unit', { unit: unitName(item.base_unit, t) }),
              numeric: true,
              render: (price) => money(price.price, price.currency),
            },
            {
              id: 'min',
              header: t('ui.purchasing.min_quantity'),
              numeric: true,
              render: (price) =>
                price.min_quantity == null ? '—' : amount(price.min_quantity, item.base_unit, t),
            },
            {
              id: 'lead',
              header: t('ui.purchasing.lead_time_days'),
              numeric: true,
              render: (price) => price.lead_time_days ?? '—',
            },
            {
              id: 'from',
              header: t('ui.purchasing.valid_from'),
              render: (price) => formatDay(price.valid_from, locale),
            },
          ]}
        />
      )}
    </section>
  );
}

/** Settings: purchase items (#2263) with the price comparison (#2264). */
export function ItemsScreen({ workspaceId, access }: { workspaceId: string; access: TradeAccess }) {
  const t = useTranslate();
  const [compared, setCompared] = useState<PurchaseItem | null>(null);
  return (
    <CardScreen<PurchaseItem>
      title={t('ui.purchasing.title_items')}
      description={t('ui.purchasing.items_body')}
      newLabel={t('ui.purchasing.new_item')}
      canEdit={access.canWrite && access.can('purchasing.manage')}
      load={useCallback(
        (query: CardQuery, signal?: AbortSignal) => listItems(workspaceId, query, signal),
        [workspaceId],
      )}
      columns={[
        {
          id: 'category',
          header: t('ui.purchasing.category'),
          render: (card) => card.category ?? '—',
        },
        {
          id: 'min_stock',
          header: t('ui.purchasing.min_stock'),
          numeric: true,
          render: (card) => amount(card.min_stock, card.base_unit, t),
        },
      ]}
      form={(props) => <ItemForm {...props} workspaceId={workspaceId} />}
      rowActions={
        access.can('cost.view')
          ? (card) => (
              <Button
                variant="secondary"
                size="sm"
                aria-label={t('ui.purchasing.compare_prices_named', { name: card.name })}
                onPress={() => setCompared(card)}
              >
                {t('ui.purchasing.prices')}
              </Button>
            )
          : undefined
      }
    >
      {compared && <ItemPrices workspaceId={workspaceId} item={compared} />}
    </CardScreen>
  );
}
