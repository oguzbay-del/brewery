import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import { listItems, listSuppliers, listWarehouses, readAll, type PurchaseItem } from './api';
import type { Supplier, Warehouse } from './api';
import { useLoad, useSubmit } from './hooks';
import {
  createRequest,
  updateRequest,
  type NewPurchaseRequest,
  type PurchaseRequest,
} from './operationsApi';
import { DayField, FormFrame, LoadState } from './parts';
import { NONE } from './references';
import { changedFields, invalid, optional, unitName, withCurrent } from './support';
import type { TradeAccess } from './support';

interface LineDraft {
  key: number;
  item: string;
  description: string;
  quantity: number;
  unit: string;
}

interface References {
  /** Empty for a requester who cannot read the cards: then a line is free text. */
  items: PurchaseItem[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
}

function bodyOf(request: PurchaseRequest): NewPurchaseRequest {
  return {
    title: request.title,
    needed_by: request.needed_by ?? null,
    supplier_id: request.supplier_id ?? null,
    warehouse_id: request.warehouse_id ?? null,
    notes: request.notes ?? null,
    lines: request.lines.map((line) => ({
      item_id: line.item_id ?? null,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
    })),
  };
}

interface RequestFormProps {
  workspaceId: string;
  access: TradeAccess;
  /** `null` for a new request. */
  request: PurchaseRequest | null;
  onSaved: (request: PurchaseRequest) => void;
  onCancel: () => void;
  onStale: () => void;
}

function RequestFields({
  workspaceId,
  request,
  references,
  onSaved,
  onCancel,
  onStale,
}: RequestFormProps & { references: References }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const { items, suppliers, warehouses } = references;
  const newLine = (key: number): LineDraft => ({
    key,
    item: items.length > 0 ? '' : NONE,
    description: '',
    quantity: Number.NaN,
    unit: '',
  });
  const [title, setTitle] = useState(request?.title ?? '');
  const [neededBy, setNeededBy] = useState(request?.needed_by ?? '');
  const [supplier, setSupplier] = useState(request?.supplier_id ?? NONE);
  const [warehouse, setWarehouse] = useState(
    request
      ? (request.warehouse_id ?? NONE)
      : (warehouses.find((item) => item.active && item.is_default)?.id ?? NONE),
  );
  const [notes, setNotes] = useState(request?.notes ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() =>
    request
      ? request.lines.map((line, index) => ({
          key: index,
          item: line.item_id ?? NONE,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
        }))
      : [newLine(0)],
  );
  const change = (key: number, next: Partial<LineDraft>) =>
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...next } : line)));
  const savedName = (id: string) =>
    request?.lines.find((line) => line.item_id === id)?.item_name ??
    t('ui.purchasing.selected_record');

  const send = () => {
    const body: NewPurchaseRequest = {
      title: title.trim(),
      needed_by: optional(neededBy),
      supplier_id: supplier === NONE ? null : supplier,
      warehouse_id: warehouse === NONE ? null : warehouse,
      notes: optional(notes),
      lines: lines.map((line) => ({
        item_id: line.item === NONE ? null : line.item,
        description: line.description.trim(),
        quantity: line.quantity,
        unit: line.unit.trim(),
      })),
    };
    void submit.save(
      () =>
        request
          ? updateRequest(workspaceId, request, changedFields(bodyOf(request), body))
          : createRequest(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(request ? 'ui.request.edit' : 'ui.request.new')}
      once={!request}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.request.subject')}
        value={title}
        onChange={setTitle}
        maxLength={200}
        isRequired
        {...invalid(error, '/title', t)}
      />
      <DayField
        label={t('ui.request.needed_by')}
        value={neededBy}
        onChange={setNeededBy}
        {...invalid(error, '/needed_by', t)}
      />
      {(suppliers.length > 0 || supplier !== NONE) && (
        <SelectField
          label={t('ui.purchasing.supplier')}
          value={supplier}
          onChange={setSupplier}
          options={withCurrent(
            [
              { value: NONE, label: t('ui.request.no_supplier') },
              ...suppliers
                .filter((item) => item.status !== 'suspended' && item.status !== 'passive')
                .map((item) => ({ value: item.id, label: item.legal_name })),
            ],
            supplier,
            request?.supplier_name ?? t('ui.purchasing.selected_record'),
          )}
          {...invalid(error, '/supplier_id', t)}
        />
      )}
      {(warehouses.length > 0 || warehouse !== NONE) && (
        <SelectField
          label={t('ui.purchasing.warehouse')}
          value={warehouse}
          onChange={setWarehouse}
          options={withCurrent(
            [
              { value: NONE, label: t('ui.purchasing.no_warehouse') },
              ...warehouses
                .filter((item) => item.active)
                .map((item) => ({ value: item.id, label: item.name })),
            ],
            warehouse,
            warehouses.find((item) => item.id === warehouse)?.name ??
              t('ui.purchasing.selected_record'),
          )}
        />
      )}
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      {lines.map((line, index) => {
        const item = items.find((candidate) => candidate.id === line.item);
        const field = (name: string) => invalid(error, `/lines/${index}/${name}`, t);
        return (
          <FieldGroup key={line.key} legend={t('ui.purchasing.line_named', { n: index + 1 })}>
            {(items.length > 0 || line.item !== NONE) && (
              <SelectField
                label={t('ui.purchasing.item')}
                isRequired
                value={line.item || null}
                onChange={(value) => {
                  const chosen = items.find((candidate) => candidate.id === value);
                  change(line.key, {
                    item: value,
                    description: '',
                    unit: chosen
                      ? (chosen.units.find((unit) => unit.is_purchase_default)?.unit ??
                        chosen.base_unit)
                      : '',
                  });
                }}
                options={withCurrent(
                  [
                    { value: NONE, label: t('ui.purchasing.free_line') },
                    ...items
                      .filter((candidate) => candidate.active)
                      .map((candidate) => ({
                        value: candidate.id,
                        label: `${candidate.code} · ${candidate.name}`,
                      })),
                  ],
                  line.item,
                  item?.name ?? savedName(line.item),
                )}
                {...field('item_id')}
              />
            )}
            <TextField
              label={t('ui.purchasing.description')}
              value={line.description}
              onChange={(description) => change(line.key, { description })}
              maxLength={500}
              isRequired={line.item === NONE}
              {...field('description')}
            />
            <NumberField
              label={t('ui.purchasing.quantity')}
              minValue={0}
              isRequired
              value={line.quantity}
              onChange={(quantity) => change(line.key, { quantity })}
              formatOptions={{ maximumFractionDigits: 4 }}
              {...field('quantity')}
            />
            {item ? (
              <SelectField
                label={t('ui.purchasing.unit')}
                isRequired
                value={line.unit || null}
                onChange={(unit) => change(line.key, { unit })}
                options={withCurrent(
                  [item.base_unit, ...item.units.map((unit) => unit.unit)].map((unit) => ({
                    value: unit,
                    label: unitName(unit, t),
                  })),
                  line.unit,
                  line.unit,
                )}
                {...field('unit')}
              />
            ) : (
              <TextField
                label={t('ui.purchasing.unit')}
                value={line.unit}
                onChange={(unit) => change(line.key, { unit })}
                maxLength={20}
                isRequired
                {...field('unit')}
              />
            )}
            {lines.length > 1 && (
              <Button
                variant="secondary"
                onPress={() => setLines((now) => now.filter((other) => other.key !== line.key))}
              >
                {t('ui.purchasing.remove_line')}
              </Button>
            )}
          </FieldGroup>
        );
      })}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setLines((now) => [...now, newLine(Math.max(...now.map((line) => line.key)) + 1)])
          }
        >
          {t('ui.purchasing.add_line')}
        </Button>
      </div>
    </FormFrame>
  );
}

/** E74: the form of a draft request. A request has no prices. */
export function RequestForm(props: RequestFormProps) {
  const { workspaceId, access } = props;
  const readsCards = access.can('purchasing.view');
  const readsWarehouses =
    readsCards ||
    access.can('sales.view') ||
    access.can('packaging.view') ||
    access.can('warehouse.manage');
  const references = useLoad(
    useCallback(
      async (signal: AbortSignal): Promise<References> => {
        const [items, suppliers, warehouses] = await Promise.all([
          readsCards
            ? readAll((cursor) => listItems(workspaceId, { limit: 200, cursor }, signal))
            : [],
          readsCards
            ? readAll((cursor) => listSuppliers(workspaceId, { limit: 200, cursor }, signal))
            : [],
          readsWarehouses
            ? readAll((cursor) => listWarehouses(workspaceId, { limit: 200, cursor }, signal))
            : [],
        ]);
        return { items, suppliers, warehouses };
      },
      [workspaceId, readsCards, readsWarehouses],
    ),
  );
  if (references.status !== 'ready') return <LoadState load={references} />;
  return <RequestFields {...props} references={references.data} />;
}
