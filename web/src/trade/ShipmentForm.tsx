import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SearchField, SelectField, StateView, TextField } from '../kit';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import { useLoad, useSubmit } from './hooks';
import {
  createShipment,
  listShippableOrders,
  listVehicles,
  updateShipment,
  type NewShipment,
  type Shipment,
} from './operationsApi';
import { DayField, FormFrame, LoadState } from './parts';
import { usePeople } from './people';
import { NONE } from './references';
import { changedFields, invalid, optional, today, withCurrent, type TradeAccess } from './support';

interface Stop {
  id: string;
  label: string;
}

function bodyOf(trip: Shipment): NewShipment {
  return {
    planned_on: trip.planned_on,
    vehicle_id: trip.vehicle_id ?? null,
    driver_id: trip.driver_id ?? null,
    notes: trip.notes ?? null,
    order_ids: trip.stops.map((stop) => stop.order_id),
  };
}

/** E70: plans a trip. The stops have buttons for their order, which a keyboard can use. */
export function ShipmentForm({
  workspaceId,
  access,
  trip,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  access: TradeAccess;
  /** `null` for a new trip. */
  trip: Shipment | null;
  onSaved: (trip: Shipment) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const submit = useSubmit();
  const { error } = submit;
  const [day, setDay] = useState(trip?.planned_on ?? today());
  const [vehicle, setVehicle] = useState(trip?.vehicle_id ?? NONE);
  const [driver, setDriver] = useState(trip?.driver_id ?? NONE);
  const [notes, setNotes] = useState(trip?.notes ?? '');
  const [stops, setStops] = useState<Stop[]>(() =>
    (trip?.stops ?? []).map((stop) => ({
      id: stop.order_id,
      label: `${stop.order_number} · ${stop.customer_name}`,
    })),
  );
  const [until, setUntil] = useState('');
  const [cityText, setCityText] = useState('');
  const [city, setCity] = useState('');
  const vehicles = useLoad(
    useCallback((signal: AbortSignal) => listVehicles(workspaceId, signal), [workspaceId]),
  );
  const waiting = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        listShippableOrders(workspaceId, { requested_until: until, city }, signal),
      [workspaceId, until, city],
    ),
  );
  if (vehicles.status !== 'ready') return <LoadState load={vehicles} />;
  const move = (index: number, by: number) =>
    setStops((now) => {
      const next = [...now];
      const [stop] = next.splice(index, 1);
      if (stop) next.splice(index + by, 0, stop);
      return next;
    });
  const send = () => {
    const body: NewShipment = {
      planned_on: day,
      vehicle_id: vehicle === NONE ? null : vehicle,
      driver_id: driver === NONE ? null : driver,
      notes: optional(notes),
      order_ids: stops.map((stop) => stop.id),
    };
    void submit.save(
      () =>
        trip
          ? updateShipment(workspaceId, trip, changedFields(bodyOf(trip), body))
          : createShipment(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(trip ? 'ui.shipment.edit' : 'ui.shipment.new')}
      once={!trip}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <DayField
        label={t('ui.shipment.planned_on')}
        value={day}
        onChange={setDay}
        isRequired
        {...invalid(error, '/planned_on', t)}
      />
      <p className="trade-muted">{t('ui.shipment.before_departure')}</p>
      <SelectField
        label={t('ui.shipment.vehicle')}
        value={vehicle}
        onChange={setVehicle}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.shipment.no_vehicle') },
            ...vehicles.data
              .filter((item) => item.active)
              .map((item) => ({
                value: item.id,
                label: [item.plate, item.name].filter((text) => text).join(' · '),
              })),
          ],
          vehicle,
          trip?.vehicle_plate ?? t('ui.purchasing.selected_record'),
        )}
        {...invalid(error, '/vehicle_id', t)}
      />
      <SelectField
        label={t('ui.shipment.driver')}
        value={driver}
        onChange={setDriver}
        options={withCurrent(
          [{ value: NONE, label: t('ui.shipment.no_driver') }, ...people.options],
          driver,
          people.name(driver),
        )}
        {...invalid(error, '/driver_id', t)}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      <Heading level={3}>{t('ui.shipment.stops')}</Heading>
      {stops.length === 0 ? (
        <p className="trade-muted">{t('ui.shipment.no_stops')}</p>
      ) : (
        <List className="trade-lines">
          {stops.map((stop, index) => (
            <ListItem key={stop.id} className="trade-line">
              <strong>{`${index + 1}. ${stop.label}`}</strong>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={index === 0}
                aria-label={t('ui.shipment.move_up_named', { name: stop.label })}
                onPress={() => move(index, -1)}
              >
                {t('ui.shipment.move_up')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={index === stops.length - 1}
                aria-label={t('ui.shipment.move_down_named', { name: stop.label })}
                onPress={() => move(index, 1)}
              >
                {t('ui.shipment.move_down')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                aria-label={t('ui.shipment.remove_stop_named', { name: stop.label })}
                onPress={() => setStops((now) => now.filter((item) => item.id !== stop.id))}
              >
                {t('ui.shipment.remove_stop')}
              </Button>
            </ListItem>
          ))}
        </List>
      )}
      <Heading level={3}>{t('ui.shipment.waiting')}</Heading>
      <div className="trade-filters">
        <DayField label={t('ui.sales_order.requested_until')} value={until} onChange={setUntil} />
        <SearchField
          label={t('ui.purchasing.city')}
          clearLabel={t('ui.purchasing.clear')}
          value={cityText}
          onChange={setCityText}
          onSubmit={(value) => setCity(value.trim())}
          onClear={() => setCity('')}
        />
      </div>
      {waiting.status !== 'ready' ? (
        <LoadState load={waiting} />
      ) : (
        <DataTable
          aria-label={t('ui.shipment.waiting')}
          rows={waiting.data
            .filter((row) => !stops.some((stop) => stop.id === row.order_id))
            .map((row) => ({ ...row, id: row.order_id }))}
          emptyState={<StateView kind="empty" title={t('ui.shipment.empty_waiting')} />}
          columns={[
            {
              id: 'order',
              header: t('ui.sales_order.order'),
              isRowHeader: true,
              render: (row) => `${row.order_number} · ${row.customer_name}`,
            },
            {
              id: 'place',
              header: t('ui.sales_order.delivery_point'),
              render: (row) =>
                [row.delivery_point_name, row.district, row.city].filter((text) => text).join(', '),
            },
            {
              id: 'requested',
              header: t('ui.sales_order.requested_date'),
              render: (row) => (row.requested_date ? formatDay(row.requested_date, locale) : '—'),
            },
            {
              id: 'packages',
              header: t('ui.shipment.packages'),
              numeric: true,
              render: (row) => formatNumber(row.packages),
            },
            {
              id: 'reserved',
              header: t('ui.sales_order.reserved'),
              numeric: true,
              render: (row) => formatNumber(row.reserved),
            },
            {
              id: 'add',
              header: t('ui.purchasing.actions'),
              render: (row) => (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t('ui.shipment.add_stop_named', { name: row.order_number })}
                  onPress={() =>
                    setStops((now) => [
                      ...now,
                      { id: row.order_id, label: `${row.order_number} · ${row.customer_name}` },
                    ])
                  }
                >
                  {t('ui.shipment.add_stop')}
                </Button>
              ),
            },
          ]}
        />
      )}
    </FormFrame>
  );
}
