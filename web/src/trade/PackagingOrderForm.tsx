import { useCallback, useState } from 'react';
import { isForbidden } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import { listBatches } from '../screens/e22/api';
import {
  createPackagingOrder,
  listItems,
  listProducts,
  listVessels,
  readAll,
  type NewPackagingOrder,
  type PackagingOrder,
  type PurchaseItem,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState } from './parts';
import { invalid, optional, optionalNumber, unitName } from './support';

/** Select value of "none". */
const NONE = 'none';

interface MaterialDraft {
  key: number;
  item: string;
  quantity: number;
  unit: string;
}

/** An optional list: a user without the read permission keeps the form without it. */
function orNone<T>(load: Promise<T[]>): Promise<T[]> {
  return load.catch((reason: unknown) => {
    if (isForbidden(reason)) return [];
    throw reason;
  });
}

function MaterialFields({
  material,
  index,
  items,
  error,
  onChange,
  onRemove,
}: {
  material: MaterialDraft;
  index: number;
  items: PurchaseItem[];
  error: unknown;
  onChange: (next: Partial<MaterialDraft>) => void;
  onRemove: () => void;
}) {
  const t = useTranslate();
  const item = items.find((candidate) => candidate.id === material.item);
  const units = item ? [item.base_unit, ...item.units.map((unit) => unit.unit)] : [];
  const field = (name: string) => invalid(error, `/materials/${index}/${name}`, t);
  return (
    <FieldGroup legend={t('ui.packaging_order.material_named', { n: index + 1 })}>
      <SelectField
        label={t('ui.purchasing.item')}
        isRequired
        value={material.item || null}
        onChange={(value) =>
          onChange({
            item: value,
            unit: items.find((candidate) => candidate.id === value)?.base_unit ?? '',
          })
        }
        options={items.map((candidate) => ({
          value: candidate.id,
          label: `${candidate.code} · ${candidate.name}`,
        }))}
        {...field('purchase_item_id')}
      />
      <NumberField
        label={t('ui.purchasing.quantity')}
        minValue={0.001}
        value={material.quantity}
        onChange={(quantity) => onChange({ quantity })}
        formatOptions={{ maximumFractionDigits: 4 }}
        isRequired
        {...field('quantity')}
      />
      <SelectField
        label={t('ui.purchasing.unit')}
        isRequired
        isDisabled={!item}
        value={material.unit || null}
        onChange={(unit) => onChange({ unit })}
        options={units.map((unit) => ({ value: unit, label: unitName(unit, t) }))}
        {...field('unit')}
      />
      <Button variant="secondary" onPress={onRemove}>
        {t('ui.packaging_order.remove_material')}
      </Button>
    </FieldGroup>
  );
}

/** E77: a new packaging work order. The server has no change of an order after this. */
export function PackagingOrderForm({
  workspaceId,
  canReadItems,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  /** False without `purchasing.view`: the server gives no purchase items, so no material. */
  canReadItems: boolean;
  onSaved: (order: PackagingOrder) => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState('');
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState(Number.NaN);
  const [volume, setVolume] = useState(Number.NaN);
  const [plannedOn, setPlannedOn] = useState('');
  const [batch, setBatch] = useState(NONE);
  const [vessel, setVessel] = useState(NONE);
  const [notes, setNotes] = useState('');
  const [materials, setMaterials] = useState<MaterialDraft[]>([]);
  const options = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const query = { active: true, limit: 200 };
        const [products, batches, vessels, items] = await Promise.all([
          readAll((cursor) => listProducts(workspaceId, { ...query, cursor }, signal)),
          orNone(listBatches(workspaceId, signal)),
          orNone(readAll((cursor) => listVessels(workspaceId, cursor, signal))),
          canReadItems
            ? orNone(readAll((cursor) => listItems(workspaceId, { ...query, cursor }, signal)))
            : [],
        ]);
        return { products, batches, vessels, items };
      },
      [workspaceId, canReadItems],
    ),
  );
  if (options.status !== 'ready') return <LoadState load={options} />;
  const { products, batches, vessels, items } = options.data;

  const send = async () => {
    const body: NewPackagingOrder = {
      code: code.trim(),
      finished_product_id: product,
      planned_quantity: quantity,
      planned_volume_l: optionalNumber(volume),
      planned_on: optional(plannedOn),
      batch_id: batch === NONE ? null : batch,
      source_vessel_id: vessel === NONE ? null : vessel,
      notes: optional(notes),
      materials: materials.map((material) => ({
        purchase_item_id: material.item,
        quantity: material.quantity,
        unit: material.unit,
      })),
    };
    const done = await submit.run(() =>
      createPackagingOrder(workspaceId, body, submit.keyFor(body)),
    );
    if (done) onSaved(done.value);
  };

  return (
    <FormFrame
      title={t('ui.packaging_order.new')}
      submit={submit}
      once
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.packaging_order.code')}
        value={code}
        onChange={setCode}
        maxLength={100}
        isRequired
        {...invalid(error, '/code', t)}
      />
      <SelectField
        label={t('ui.finished_stock.product')}
        isRequired
        value={product || null}
        onChange={setProduct}
        options={products.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
        {...invalid(error, '/finished_product_id', t)}
      />
      <NumberField
        label={t('ui.packaging_order.planned_quantity')}
        minValue={1}
        maxValue={1_000_000}
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 0 }}
        isRequired
        {...invalid(error, '/planned_quantity', t)}
      />
      <NumberField
        label={t('ui.packaging_order.planned_volume')}
        unit="L"
        minValue={0.01}
        value={volume}
        onChange={setVolume}
        formatOptions={{ maximumFractionDigits: 2 }}
        {...invalid(error, '/planned_volume_l', t)}
      />
      <DayField
        label={t('ui.packaging_order.planned_on')}
        value={plannedOn}
        onChange={setPlannedOn}
      />
      <SelectField
        label={t('ui.packaging_order.batch')}
        value={batch}
        onChange={setBatch}
        options={[
          { value: NONE, label: t('ui.packaging_order.not_set') },
          ...batches.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
        ]}
        {...invalid(error, '/batch_id', t)}
      />
      <SelectField
        label={t('ui.packaging_order.vessel')}
        value={vessel}
        onChange={setVessel}
        options={[
          { value: NONE, label: t('ui.packaging_order.not_set') },
          ...vessels.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
        ]}
        {...invalid(error, '/source_vessel_id', t)}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      {materials.map((material, index) => (
        <MaterialFields
          key={material.key}
          material={material}
          index={index}
          // The server takes each item one time.
          items={items.filter(
            (item) =>
              item.id === material.item || !materials.some((other) => other.item === item.id),
          )}
          error={error}
          onChange={(next) =>
            setMaterials((now) =>
              now.map((other) => (other.key === material.key ? { ...other, ...next } : other)),
            )
          }
          onRemove={() => setMaterials((now) => now.filter((other) => other.key !== material.key))}
        />
      ))}
      {items.length > 0 ? (
        <div className="trade-actions">
          <Button
            variant="secondary"
            isDisabled={materials.length >= 50}
            onPress={() =>
              setMaterials((now) => [
                ...now,
                {
                  key: Math.max(-1, ...now.map((other) => other.key)) + 1,
                  item: '',
                  quantity: Number.NaN,
                  unit: '',
                },
              ])
            }
          >
            {t('ui.packaging_order.add_material')}
          </Button>
        </div>
      ) : (
        <p className="trade-muted">
          {t(canReadItems ? 'ui.packaging_order.no_items' : 'ui.packaging_order.items_hidden')}
        </p>
      )}
    </FormFrame>
  );
}
