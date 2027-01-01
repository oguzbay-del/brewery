import { useCallback, useState } from 'react';
import { newUuid } from '../api/client';
import { useTranslate } from '../i18n/useText';
import { Checkbox, NumberField, SelectField, TextField } from '../kit';
import { readAll } from './api';
import { useLoad, useSubmit } from './hooks';
import {
  deliverStop,
  listKegPositions,
  type NewDelivery,
  type Shipment,
  type ShipmentLoad,
  type ShipmentStop,
} from './operationsApi';
import { DayField, FormFrame, LoadState } from './parts';
import { NONE } from './references';
import { DELIVERY_REASONS, invalid, localDay, optional, today, type TradeAccess } from './support';

const CONDITIONS = ['good', 'damaged'] as const;

/**
 * The time of a delivery from paper, which gives only a day: noon, but not before the departure.
 * `null` for today: the server then takes the current time.
 */
function timeOf(day: string, departed: string | null | undefined): string | null {
  if (!day || day === today()) return null;
  const noon = new Date(`${day}T12:00:00`);
  const start = departed ? new Date(departed) : noon;
  return (localDay(start.getTime()) === day && start > noon ? start : noon).toISOString();
}

/** The kegs of a line to name: only when a part of the line goes, because else all or none go. */
export function KegChoice({
  load,
  taken,
  rest,
  label,
  chosen,
  onChange,
}: {
  load: ShipmentLoad;
  /** Packages of the line that go. */
  taken: number;
  /** Packages of the line that stay. */
  rest: number;
  label: string;
  chosen: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
}) {
  const kegs = load.kegs.filter((keg) => keg.status === 'loaded');
  if (kegs.length === 0 || !(taken > 0) || !(rest > 0)) return null;
  return (
    <>
      <p className="trade-muted">{label}</p>
      {kegs.map((keg) => (
        <Checkbox
          key={keg.id}
          label={keg.serial_number}
          isSelected={chosen.has(keg.container_id)}
          onChange={(selected) => {
            const next = new Set(chosen);
            if (selected) next.add(keg.container_id);
            else next.delete(keg.container_id);
            onChange(next);
          }}
        />
      ))}
    </>
  );
}

/** E71: what the customer took. The office types it from the paper list of the driver. */
export function DeliveryForm({
  workspaceId,
  trip,
  stop,
  access,
  fromPaper,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  trip: Shipment;
  stop: ShipmentStop;
  access: TradeAccess;
  fromPaper: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [deliveryId] = useState(newUuid);
  // The office often types the list on a later day; the customer got the goods on the trip.
  const [day, setDay] = useState(() => (trip.returned_at ? localDay(trip.returned_at) : today()));
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(stop.loads.map((load) => [load.id, load.quantity])),
  );
  const [kegs, setKegs] = useState<ReadonlySet<string>>(new Set());
  const [empties, setEmpties] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [receiver, setReceiver] = useState('');
  const seesKegs = access.can('field.view');
  const atCustomer = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        seesKegs
          ? readAll((cursor) =>
              listKegPositions(
                workspaceId,
                { customer_id: stop.customer_id, status: 'with_customer', limit: 200, cursor },
                signal,
              ),
            )
          : Promise.resolve([]),
      [workspaceId, seesKegs, stop.customer_id],
    ),
  );
  if (atCustomer.status !== 'ready') return <LoadState load={atCustomer} />;
  const countOf = (load: ShipmentLoad) => counts[load.id] ?? Number.NaN;
  const all = stop.loads.every((load) => countOf(load) === load.quantity);
  const some = stop.loads.some((load) => countOf(load) > 0);
  // A keg counts only while a part of its line goes.
  const partial = new Set(
    stop.loads
      .filter((load) => countOf(load) > 0 && countOf(load) < load.quantity)
      .flatMap((load) => load.kegs.map((keg) => keg.container_id)),
  );
  const send = async () => {
    const body: NewDelivery = {
      client_delivery_id: deliveryId,
      lines: stop.loads.map((load) => ({ load_line_id: load.id, quantity: countOf(load) })),
      kegs: [...kegs].filter((id) => partial.has(id)).map((id) => ({ container_id: id })),
      collected: Object.entries(empties)
        .filter(([, condition]) => condition !== NONE)
        .map(([id, condition]) => ({ container_id: id, condition })),
      reason_code: all ? null : reason || null,
      reason_note: all ? null : optional(note),
      receiver_name: some ? optional(receiver) : null,
      from_paper: fromPaper,
      delivered_at: fromPaper ? timeOf(day, trip.departed_at) : null,
    };
    const done = await submit.run(() =>
      deliverStop(workspaceId, trip.id, stop.id, body, submit.keyFor(body)),
    );
    if (done) onSaved();
  };
  const title = t('ui.shipment.deliver_named', { name: stop.customer_name });
  return (
    <FormFrame title={title} once submit={submit} onSubmit={() => void send()} onCancel={onCancel}>
      <p className="trade-muted">
        {t(fromPaper ? 'ui.shipment.paper_hint' : 'ui.shipment.deliver_hint')}
      </p>
      {fromPaper && (
        <DayField
          label={t('ui.shipment.delivered_on')}
          value={day}
          onChange={setDay}
          isRequired
          {...invalid(error, '/delivered_at', t)}
        />
      )}
      {stop.loads.map((load, index) => (
        <div key={load.id} className="trade-fields">
          <NumberField
            label={`${load.product_name} · ${load.lot_code}`}
            description={t('ui.shipment.loaded_count', { count: load.quantity })}
            minValue={0}
            maxValue={load.quantity}
            isRequired
            value={countOf(load)}
            onChange={(value) => setCounts((now) => ({ ...now, [load.id]: value }))}
            formatOptions={{ maximumFractionDigits: 0 }}
            {...invalid(error, `/lines/${index}/quantity`, t)}
          />
          <KegChoice
            load={load}
            taken={countOf(load)}
            rest={load.quantity - countOf(load)}
            label={t('ui.shipment.choose_delivered_kegs')}
            chosen={kegs}
            onChange={setKegs}
          />
        </div>
      ))}
      {!all && (
        <>
          <SelectField
            label={t('ui.shipment.reason')}
            isRequired
            value={reason || null}
            onChange={setReason}
            options={DELIVERY_REASONS.map((value) => ({
              value,
              label: t(`ui.shipment.reason_${value}`),
            }))}
            {...invalid(error, '/reason_code', t)}
          />
          <TextField
            label={t('ui.shipment.reason_note')}
            value={note}
            onChange={setNote}
            maxLength={500}
          />
        </>
      )}
      {some && (
        <TextField
          label={t('ui.shipment.receiver')}
          value={receiver}
          onChange={setReceiver}
          maxLength={200}
          isRequired
          {...invalid(error, '/receiver_name', t)}
        />
      )}
      {atCustomer.data.length > 0 && (
        <p className="trade-muted">{t('ui.shipment.collected_hint')}</p>
      )}
      {atCustomer.data.map((keg) => (
        <SelectField
          key={keg.container_id}
          label={t('ui.shipment.empty_keg_named', { serial: keg.serial_number })}
          value={empties[keg.container_id] ?? NONE}
          onChange={(value) => setEmpties((now) => ({ ...now, [keg.container_id]: value }))}
          options={[
            { value: NONE, label: t('ui.shipment.not_collected') },
            ...CONDITIONS.map((value) => ({
              value,
              label: t(`ui.keg_tracking.condition_${value}`),
            })),
          ]}
        />
      ))}
    </FormFrame>
  );
}
