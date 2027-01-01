import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { NumberField, TextField } from '../kit';
import { KegChoice } from './DeliveryForm';
import { useSubmit } from './hooks';
import { closeShipment, type Shipment, type ShipmentLoad } from './operationsApi';
import { FormFrame } from './parts';
import { invalid, optional } from './support';

const open = (load: ShipmentLoad) => load.quantity - load.delivered_quantity;

/** E72: the count at the end of a trip: loaded = delivered + returned, or a reason. */
export function ShipmentCloseForm({
  workspaceId,
  trip,
  onDone,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  trip: Shipment;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const loads = trip.stops.flatMap((stop) =>
    stop.loads.filter((load) => open(load) > 0).map((load) => ({ stop, load })),
  );
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(loads.map(({ load }) => [load.id, open(load)])),
  );
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState('');
  const countOf = (load: ShipmentLoad) => counts[load.id] ?? Number.NaN;
  const differs = loads.some(({ load }) => countOf(load) < open(load));
  const partial = new Set(
    loads
      .filter(({ load }) => countOf(load) > 0 && countOf(load) < open(load))
      .flatMap(({ load }) => load.kegs.map((keg) => keg.container_id)),
  );
  const send = () =>
    void submit.save(
      () =>
        closeShipment(workspaceId, trip, {
          returned: loads.map(({ load }) => ({ load_line_id: load.id, quantity: countOf(load) })),
          missing_kegs: [...missing]
            .filter((id) => partial.has(id))
            .map((id) => ({ container_id: id })),
          reason: differs ? optional(reason) : null,
        }),
      onDone,
      onStale,
    );
  return (
    <FormFrame
      title={t('ui.shipment.step_close')}
      saveLabel={t('ui.shipment.step_close')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">
        {t(loads.length > 0 ? 'ui.shipment.hint_close' : 'ui.shipment.hint_close_empty')}
      </p>
      {loads.map(({ stop, load }, index) => (
        <div key={load.id} className="trade-fields">
          <NumberField
            label={`${stop.customer_name} · ${load.product_name} · ${load.lot_code}`}
            description={t('ui.shipment.not_delivered_count', { count: open(load) })}
            minValue={0}
            maxValue={open(load)}
            isRequired
            value={countOf(load)}
            onChange={(value) => setCounts((now) => ({ ...now, [load.id]: value }))}
            formatOptions={{ maximumFractionDigits: 0 }}
            {...invalid(submit.error, `/returned/${index}/quantity`, t)}
          />
          <KegChoice
            load={load}
            taken={open(load) - countOf(load)}
            rest={countOf(load)}
            label={t('ui.shipment.choose_missing_kegs')}
            chosen={missing}
            onChange={setMissing}
          />
        </div>
      ))}
      {differs && (
        <TextField
          label={t('ui.shipment.difference_reason')}
          value={reason}
          onChange={setReason}
          maxLength={500}
          isRequired
        />
      )}
    </FormFrame>
  );
}
