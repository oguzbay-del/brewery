import { useCallback, useState } from 'react';
import { isForbidden } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Checkbox, NumberField, SelectField, TextField } from '../kit';
import { listRecipes } from '../recipes/list/api';
import { listPackageTypes } from '../screens/web-06/api';
import {
  createProduct,
  listProducts,
  readAll,
  updateProduct,
  type CardQuery,
  type FinishedProduct,
  type NewFinishedProduct,
} from './api';
import { CardScreen, type CardFormProps } from './CardScreen';
import { useLoad, useSubmit } from './hooks';
import { CurrencyField, FormFrame, LoadState } from './parts';
import {
  changedFields,
  invalid,
  money,
  optional,
  optionalNumber,
  withCurrent,
  type TradeAccess,
} from './support';

/** Select value of "no recipe". */
const NONE = 'none';

function bodyOf(card: FinishedProduct): Required<NewFinishedProduct> {
  return {
    code: card.code,
    name: card.name,
    recipe_id: card.recipe_id ?? null,
    package_type_id: card.package_type_id,
    shelf_life_days: card.shelf_life_days ?? null,
    barcode: card.barcode ?? null,
    deposit_amount: card.deposit_amount ?? null,
    deposit_currency: card.deposit_currency ?? null,
    gross_weight_kg: card.gross_weight_kg ?? null,
    active: card.active,
    notes: card.notes ?? null,
  };
}

function ProductForm({
  workspaceId,
  card,
  onSaved,
  onCancel,
  onStale,
}: CardFormProps<FinishedProduct> & { workspaceId: string }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const options = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [packages, recipes] = await Promise.all([
          listPackageTypes(workspaceId, signal),
          readAll((cursor) => listRecipes(workspaceId, { limit: 200, cursor }, signal)).catch(
            (reason: unknown) => {
              // The recipe is optional, so a user without `recipe.view` keeps the form.
              if (isForbidden(reason)) return [];
              throw reason;
            },
          ),
        ]);
        return { packages: packages.items, recipes };
      },
      [workspaceId],
    ),
  );
  const [code, setCode] = useState(card?.code ?? '');
  const [name, setName] = useState(card?.name ?? '');
  const [recipe, setRecipe] = useState(card?.recipe_id ?? NONE);
  const [packageType, setPackageType] = useState(card?.package_type_id ?? '');
  const [shelfLife, setShelfLife] = useState(card?.shelf_life_days ?? Number.NaN);
  const [barcode, setBarcode] = useState(card?.barcode ?? '');
  const [deposit, setDeposit] = useState(card?.deposit_amount ?? Number.NaN);
  const [currency, setCurrency] = useState(card?.deposit_currency ?? '');
  const [weight, setWeight] = useState(card?.gross_weight_kg ?? Number.NaN);
  const [active, setActive] = useState(card?.active ?? true);
  const [notes, setNotes] = useState(card?.notes ?? '');

  if (options.status !== 'ready') return <LoadState load={options} />;
  const selected = t('ui.purchasing.selected_record');

  const send = () => {
    const body: NewFinishedProduct = {
      code: code.trim(),
      name: name.trim(),
      recipe_id: recipe === NONE ? null : recipe,
      package_type_id: packageType,
      shelf_life_days: optionalNumber(shelfLife),
      barcode: optional(barcode),
      deposit_amount: optionalNumber(deposit),
      deposit_currency: optional(currency),
      gross_weight_kg: optionalNumber(weight),
      active,
      notes: optional(notes),
    };
    void submit.save(
      () =>
        card
          ? updateProduct(workspaceId, card, changedFields(bodyOf(card), body))
          : createProduct(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(card ? 'ui.purchasing.edit_product' : 'ui.purchasing.new_product')}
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
      <SelectField
        label={t('ui.purchasing.package_type')}
        isRequired
        value={packageType || null}
        onChange={setPackageType}
        options={withCurrent(
          options.data.packages.map((item) => ({ value: item.id, label: item.name })),
          packageType,
          selected,
        )}
        {...invalid(error, '/package_type_id', t)}
      />
      <SelectField
        label={t('ui.purchasing.recipe')}
        value={recipe}
        onChange={setRecipe}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.purchasing.no_recipe') },
            ...options.data.recipes.map((item) => ({ value: item.id, label: item.name })),
          ],
          recipe,
          selected,
        )}
      />
      <NumberField
        label={t('ui.purchasing.shelf_life_days')}
        minValue={0}
        step={1}
        value={shelfLife}
        onChange={setShelfLife}
        {...invalid(error, '/shelf_life_days', t)}
      />
      <TextField
        label={t('ui.purchasing.barcode')}
        value={barcode}
        onChange={setBarcode}
        maxLength={64}
        {...invalid(error, '/barcode', t)}
      />
      <NumberField
        label={t('ui.purchasing.deposit')}
        minValue={0}
        value={deposit}
        onChange={setDeposit}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...invalid(error, '/deposit_amount', t)}
      />
      <CurrencyField
        value={currency}
        onChange={setCurrency}
        isRequired={!Number.isNaN(deposit)}
        {...invalid(error, '/deposit_currency', t)}
      />
      <NumberField
        label={t('ui.purchasing.gross_weight')}
        minValue={0.001}
        maxValue={10000}
        value={weight}
        onChange={setWeight}
        formatOptions={{ maximumFractionDigits: 3 }}
        {...invalid(error, '/gross_weight_kg', t)}
      />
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

/** Settings: finished product cards (#2263). */
export function ProductsScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  return (
    <CardScreen<FinishedProduct>
      title={t('ui.purchasing.title_products')}
      description={t('ui.purchasing.products_body')}
      newLabel={t('ui.purchasing.new_product')}
      canEdit={access.canWrite && access.can('packaging.manage')}
      load={useCallback(
        (query: CardQuery, signal?: AbortSignal) => listProducts(workspaceId, query, signal),
        [workspaceId],
      )}
      columns={[
        {
          id: 'barcode',
          header: t('ui.purchasing.barcode'),
          render: (card) => card.barcode ?? '—',
        },
        {
          id: 'shelf_life',
          header: t('ui.purchasing.shelf_life_days'),
          numeric: true,
          render: (card) => card.shelf_life_days ?? '—',
        },
        {
          id: 'deposit',
          header: t('ui.purchasing.deposit'),
          numeric: true,
          render: (card) =>
            card.deposit_amount != null && card.deposit_currency
              ? money(card.deposit_amount, card.deposit_currency)
              : '—',
        },
      ]}
      form={(props) => <ProductForm {...props} workspaceId={workspaceId} />}
    />
  );
}
