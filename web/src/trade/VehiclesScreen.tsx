import { useCallback, useState } from 'react';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, Checkbox, DataTable, NumberField, StateView, TextField } from '../kit';
import { useLoad, useSubmit } from './hooks';
import {
  createVehicle,
  listVehicles,
  updateVehicle,
  type NewVehicle,
  type Vehicle,
} from './operationsApi';
import { FormFrame, LoadState, StaleDraft, TradePage } from './parts';
import {
  changedFields,
  invalid,
  optional,
  optionalNumber,
  plansTrips,
  type TradeAccess,
} from './support';

function bodyOf(card: Vehicle): NewVehicle {
  return {
    plate: card.plate,
    name: card.name ?? null,
    capacity_weight_kg: card.capacity_weight_kg ?? null,
    capacity_volume_l: card.capacity_volume_l ?? null,
    capacity_kegs: card.capacity_kegs ?? null,
    notes: card.notes ?? null,
    active: card.active,
  };
}

function VehicleForm({
  workspaceId,
  card,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  card: Vehicle | null;
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [plate, setPlate] = useState(card?.plate ?? '');
  const [name, setName] = useState(card?.name ?? '');
  const [weight, setWeight] = useState(card?.capacity_weight_kg ?? Number.NaN);
  const [volume, setVolume] = useState(card?.capacity_volume_l ?? Number.NaN);
  const [kegs, setKegs] = useState(card?.capacity_kegs ?? Number.NaN);
  const [notes, setNotes] = useState(card?.notes ?? '');
  const [active, setActive] = useState(card?.active ?? true);
  const send = () => {
    const body: NewVehicle = {
      plate: plate.trim(),
      name: optional(name),
      capacity_weight_kg: optionalNumber(weight),
      capacity_volume_l: optionalNumber(volume),
      capacity_kegs: optionalNumber(kegs),
      notes: optional(notes),
      active,
    };
    void submit.save(
      () =>
        card
          ? updateVehicle(workspaceId, card, changedFields(bodyOf(card), body))
          : createVehicle(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(card ? 'ui.shipment.edit_vehicle' : 'ui.shipment.new_vehicle')}
      once={!card}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.shipment.plate')}
        value={plate}
        onChange={setPlate}
        maxLength={20}
        isRequired
        {...invalid(error, '/plate', t)}
      />
      <TextField
        label={t('ui.purchasing.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        {...invalid(error, '/name', t)}
      />
      <p className="trade-muted">{t('ui.shipment.capacity_hint')}</p>
      <NumberField
        label={t('ui.shipment.capacity_weight')}
        minValue={0}
        value={weight}
        onChange={setWeight}
        {...invalid(error, '/capacity_weight_kg', t)}
      />
      <NumberField
        label={t('ui.shipment.capacity_volume')}
        minValue={0}
        value={volume}
        onChange={setVolume}
        {...invalid(error, '/capacity_volume_l', t)}
      />
      <NumberField
        label={t('ui.shipment.capacity_kegs')}
        minValue={1}
        value={kegs}
        onChange={setKegs}
        formatOptions={{ maximumFractionDigits: 0 }}
        {...invalid(error, '/capacity_kegs', t)}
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

/** Settings: the vehicles of the deliveries (#2270). */
export function VehiclesScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState<Vehicle | 'new' | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const vehicles = useLoad(
    useCallback((signal: AbortSignal) => listVehicles(workspaceId, signal), [workspaceId]),
  );
  const canEdit = access.canWrite && plansTrips(access);
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) vehicles.reload();
  };
  const start = (card: Vehicle | 'new') => {
    setNotice(null);
    setOpen(card);
  };
  const limit = (value: number | null | undefined) => (value == null ? '—' : formatNumber(value));
  return (
    <TradePage
      title={t('ui.shipment.vehicles')}
      actions={
        canEdit &&
        !open && <Button onPress={() => start('new')}>{t('ui.shipment.new_vehicle')}</Button>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open && (
        <VehicleForm
          key={open === 'new' ? 'new' : open.id}
          workspaceId={workspaceId}
          card={open === 'new' ? null : open}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      )}
      {vehicles.status !== 'ready' ? (
        <LoadState load={vehicles} />
      ) : (
        <DataTable
          aria-label={t('ui.shipment.vehicles')}
          rows={vehicles.data}
          emptyState={<StateView kind="empty" title={t('ui.shipment.empty_vehicles')} />}
          columns={[
            {
              id: 'plate',
              header: t('ui.shipment.plate'),
              isRowHeader: true,
              render: (row) => row.plate,
            },
            { id: 'name', header: t('ui.purchasing.name'), render: (row) => row.name ?? '—' },
            {
              id: 'weight',
              header: t('ui.shipment.capacity_weight'),
              numeric: true,
              render: (row) => limit(row.capacity_weight_kg),
            },
            {
              id: 'volume',
              header: t('ui.shipment.capacity_volume'),
              numeric: true,
              render: (row) => limit(row.capacity_volume_l),
            },
            {
              id: 'kegs',
              header: t('ui.shipment.capacity_kegs'),
              numeric: true,
              render: (row) => limit(row.capacity_kegs),
            },
            {
              id: 'active',
              header: t('ui.purchasing.status'),
              render: (row) => t(row.active ? 'ui.purchasing.active' : 'ui.purchasing.inactive'),
            },
            ...(canEdit
              ? [
                  {
                    id: 'actions',
                    header: t('ui.purchasing.actions'),
                    render: (row: Vehicle) => (
                      <Button
                        variant="secondary"
                        size="sm"
                        // Another form in place of an open one would lose its values and its key.
                        isDisabled={open !== null}
                        aria-label={t('ui.purchasing.edit_named', { name: row.plate })}
                        onPress={() => start(row)}
                      >
                        {t('ui.purchasing.edit')}
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
    </TradePage>
  );
}
