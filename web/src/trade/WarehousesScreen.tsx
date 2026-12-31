import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Checkbox, TextField } from '../kit';
import {
  createWarehouse,
  listWarehouses,
  updateWarehouse,
  type CardQuery,
  type NewWarehouse,
  type Warehouse,
} from './api';
import { CardScreen, type CardFormProps } from './CardScreen';
import { useSubmit } from './hooks';
import { FormFrame } from './parts';
import { changedFields, invalid, optional, type TradeAccess } from './support';

function bodyOf(card: Warehouse): Required<NewWarehouse> {
  return {
    code: card.code,
    name: card.name,
    address: card.address ?? null,
    is_default: card.is_default,
    active: card.active,
    notes: card.notes ?? null,
  };
}

function WarehouseForm({
  workspaceId,
  card,
  onSaved,
  onCancel,
  onStale,
}: CardFormProps<Warehouse> & { workspaceId: string }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState(card?.code ?? '');
  const [name, setName] = useState(card?.name ?? '');
  const [address, setAddress] = useState(card?.address ?? '');
  const [isDefault, setDefault] = useState(card?.is_default ?? false);
  const [active, setActive] = useState(card?.active ?? true);
  const [notes, setNotes] = useState(card?.notes ?? '');

  const send = () => {
    const body = {
      code: code.trim(),
      name: name.trim(),
      address: optional(address),
      is_default: isDefault,
      active,
      notes: optional(notes),
    };
    void submit.save(
      () =>
        card
          ? updateWarehouse(workspaceId, card, changedFields(bodyOf(card), body))
          : createWarehouse(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(card ? 'ui.purchasing.edit_warehouse' : 'ui.purchasing.new_warehouse')}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.code')}
        value={code}
        onChange={setCode}
        maxLength={50}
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
        label={t('ui.purchasing.address')}
        value={address}
        onChange={setAddress}
        maxLength={500}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      <Checkbox
        label={t('ui.purchasing.default_warehouse')}
        description={t('ui.purchasing.default_warehouse_hint')}
        isSelected={isDefault}
        onChange={setDefault}
      />
      <Checkbox label={t('ui.purchasing.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

/** Settings: warehouses (#2263). */
export function WarehousesScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  return (
    <CardScreen<Warehouse>
      title={t('ui.purchasing.title_warehouses')}
      description={t('ui.purchasing.warehouses_body')}
      newLabel={t('ui.purchasing.new_warehouse')}
      canEdit={access.canWrite && access.can('warehouse.manage')}
      load={useCallback(
        (query: CardQuery, signal?: AbortSignal) => listWarehouses(workspaceId, query, signal),
        [workspaceId],
      )}
      columns={[
        {
          id: 'address',
          header: t('ui.purchasing.address'),
          render: (card) => card.address ?? '—',
        },
        {
          id: 'default',
          header: t('ui.purchasing.default_warehouse'),
          render: (card) => (card.is_default ? t('ui.purchasing.yes') : '—'),
        },
      ]}
      form={(props) => <WarehouseForm {...props} workspaceId={workspaceId} />}
    />
  );
}
