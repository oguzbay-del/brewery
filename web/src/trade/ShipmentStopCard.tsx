import { useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, NumberField, StatusBadge } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { salesOrderHash } from '../shell/screenLinks';
import { DeliveryForm } from './DeliveryForm';
import { FileLink } from './files';
import { useSubmit } from './hooks';
import {
  addStopKeg,
  loadStop,
  removeStopKeg,
  unloadStop,
  type Shipment,
  type ShipmentLoad,
  type ShipmentStop,
} from './operationsApi';
import { Facts, WriteError } from './parts';
import { ContainerField, NONE } from './references';
import { plansTrips, seesCustomers, type TradeAccess } from './support';

/** Takes packages of one lot into the vehicle. The quantity starts with what the order holds. */
function PickLine({
  label,
  quantity: held,
  busy,
  onLoad,
}: {
  label: string;
  quantity: number;
  busy: boolean;
  onLoad: (quantity: number) => void;
}) {
  const t = useTranslate();
  const [quantity, setQuantity] = useState(held);
  return (
    <div className="trade-actions">
      <NumberField
        label={label}
        minValue={1}
        maxValue={held}
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 0 }}
      />
      <Button
        variant="secondary"
        isDisabled={busy || Number.isNaN(quantity)}
        aria-label={t('ui.shipment.load_named', { name: label })}
        onPress={() => onLoad(quantity)}
      >
        {t('ui.shipment.load_packages')}
      </Button>
    </div>
  );
}

/** One stop of a trip: what to pick, what is in the vehicle, and the delivery (E69, E71). */
export function ShipmentStopCard({
  workspaceId,
  trip,
  stop,
  access,
  canWork,
  onChanged,
}: {
  workspaceId: string;
  trip: Shipment;
  stop: ShipmentStop;
  access: TradeAccess;
  canWork: boolean;
  onChanged: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const submit = useSubmit();
  // After a lost answer only the same write can go again: another one would drop its key.
  const [last, setLast] = useState<(() => Promise<unknown>) | null>(null);
  const blocked = submit.busy || submit.unknown;
  const [delivering, setDelivering] = useState(false);
  const [keg, setKeg] = useState(NONE);
  const loading = canWork && trip.status === 'loading';
  const plans = plansTrips(access);
  const canDeliver =
    canWork &&
    !stop.delivery &&
    (trip.status === 'in_transit' || (trip.status === 'returned' && plans));
  const { delivery } = stop;
  const run = async (write: () => Promise<unknown>) => {
    setLast(() => write);
    if (await submit.run(write)) onChanged();
  };
  const retry = async () => {
    if (!last) return;
    await submit.run(last);
    // A repeated removal finds nothing, so the trip shows what is saved.
    onChanged();
  };
  const scan = async () => {
    const body = { stop: stop.id, keg };
    await run(async () => {
      await addStopKeg(workspaceId, trip.id, stop.id, keg, submit.keyFor(body));
      setKeg(NONE);
    });
  };
  const loadText = (load: ShipmentLoad) =>
    [
      `${load.product_name} · ${load.lot_code}`,
      t('ui.shipment.loaded_count', { count: load.quantity }),
      delivery && t('ui.shipment.delivered_count', { count: load.delivered_quantity }),
      trip.status === 'closed' &&
        t('ui.shipment.returned_count', { count: load.returned_quantity }),
    ]
      .filter((text) => text)
      .join(' · ');
  return (
    <ListItem className="trade-card">
      <div className="trade-card__header">
        <Heading level={3}>{`${stop.seq}. ${stop.customer_name}`}</Heading>
        {seesCustomers(access) ? (
          <TextLink href={salesOrderHash(stop.order_id)}>{stop.order_number}</TextLink>
        ) : (
          <span>{stop.order_number}</span>
        )}
        {delivery && (
          <StatusBadge
            tone={delivery.outcome === 'delivered' ? 'success' : 'warning'}
            label={t(`ui.shipment.outcome_${delivery.outcome}`)}
          />
        )}
      </div>
      <Facts
        fields={[
          [
            t('ui.sales_order.delivery_point'),
            [stop.delivery_point_name, stop.address, stop.district, stop.city]
              .filter((text) => text)
              .join(', '),
          ],
          [
            t('ui.sales_order.requested_date'),
            stop.requested_date && formatDay(stop.requested_date, locale),
          ],
          [
            t('ui.customer.window'),
            stop.window_from && stop.window_to && `${stop.window_from}–${stop.window_to}`,
          ],
          [
            t('ui.shipment.contact'),
            [stop.contact_name, stop.contact_phone].filter((text) => text).join(' · '),
          ],
          [t('ui.customer.entry_note'), stop.entry_note],
          [
            t('ui.shipment.delivered_at'),
            delivery &&
              [
                formatDateTime(delivery.delivered_at, locale),
                delivery.from_paper && t('ui.shipment.from_paper'),
              ]
                .filter((text) => text)
                .join(' · '),
          ],
          [t('ui.shipment.receiver'), delivery?.receiver_name],
          [
            t('ui.shipment.reason'),
            delivery?.reason_code &&
              [t(`ui.shipment.reason_${delivery.reason_code}`), delivery.reason_note]
                .filter((text) => text)
                .join(' · '),
          ],
          [
            t('ui.shipment.collected'),
            stop.collected
              .map((item) =>
                item.condition === 'damaged'
                  ? `${item.serial_number} (${t('ui.keg_tracking.condition_damaged')})`
                  : item.serial_number,
              )
              .join(', '),
          ],
        ]}
      />
      {delivery?.signature_file_id && (
        <FileLink
          workspaceId={workspaceId}
          fileId={delivery.signature_file_id}
          label={t('ui.shipment.signature')}
        />
      )}
      {submit.error != null && (
        <WriteError error={submit.error} unknownText={t('ui.sales.unknown_once')} />
      )}
      {submit.unknown && (
        <div className="trade-actions">
          <Button isDisabled={submit.busy} onPress={() => void retry()}>
            {t('ui.purchasing.retry')}
          </Button>
        </div>
      )}
      {stop.loads.length > 0 && (
        <List className="trade-lines" aria-label={t('ui.shipment.in_vehicle')}>
          {stop.loads.map((load) => (
            <ListItem key={load.id} className="trade-line">
              <span>{loadText(load)}</span>
              {trip.status === 'loading' && !load.can_ship && (
                <StatusBadge tone="error" label={t('ui.shipment.cannot_ship')} />
              )}
              {load.kegs.map((item) => (
                <span key={item.id}>
                  {item.serial_number}
                  {item.status === 'missing' && ` (${t('ui.shipment.keg_missing')})`}
                  {loading && (
                    <Button
                      variant="secondary"
                      size="sm"
                      isDisabled={blocked}
                      aria-label={t('ui.shipment.remove_keg_named', { serial: item.serial_number })}
                      onPress={() =>
                        void run(() => removeStopKeg(workspaceId, trip.id, item.container_id))
                      }
                    >
                      {t('ui.shipment.remove_stop')}
                    </Button>
                  )}
                </span>
              ))}
              {loading && (
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={blocked}
                  aria-label={t('ui.shipment.unload_named', { name: load.lot_code })}
                  onPress={() => void run(() => unloadStop(workspaceId, trip.id, load.id))}
                >
                  {t('ui.shipment.unload')}
                </Button>
              )}
            </ListItem>
          ))}
        </List>
      )}
      {stop.lines
        .filter((line) => line.loaded_quantity < line.quantity)
        .map((line) => (
          <div key={line.order_line_id} className="trade-fields">
            <p>
              {t('ui.shipment.to_load', {
                name: line.product_name,
                count: line.quantity - line.loaded_quantity,
              })}
            </p>
            {line.picks.length === 0 && <p className="trade-muted">{t('ui.shipment.no_picks')}</p>}
            {line.picks.map((pick) => {
              const label = [
                line.product_name,
                pick.lot_code,
                pick.expires_on && formatDay(pick.expires_on, locale),
              ]
                .filter((text) => text)
                .join(' · ');
              const body = (quantity: number) => ({ lot_id: pick.lot_id, quantity });
              return loading ? (
                <PickLine
                  key={`${pick.lot_id}:${pick.quantity}`}
                  label={label}
                  quantity={pick.quantity}
                  busy={blocked}
                  onLoad={(quantity) =>
                    void run(() =>
                      loadStop(
                        workspaceId,
                        trip.id,
                        stop.id,
                        body(quantity),
                        submit.keyFor({ stop: stop.id, ...body(quantity) }),
                      ),
                    )
                  }
                />
              ) : (
                <p key={pick.lot_id} className="trade-muted">
                  {`${label}: ${pick.quantity}`}
                </p>
              );
            })}
          </div>
        ))}
      {loading && stop.loads.length > 0 && access.can('field.view') && (
        <div className="trade-fields">
          <ContainerField workspaceId={workspaceId} value={keg} onChange={setKeg} />
          <div className="trade-actions">
            <Button
              variant="secondary"
              isDisabled={blocked || keg === NONE}
              onPress={() => void scan()}
            >
              {t('ui.shipment.add_keg')}
            </Button>
          </div>
        </div>
      )}
      {delivering ? (
        <DeliveryForm
          workspaceId={workspaceId}
          trip={trip}
          stop={stop}
          access={access}
          fromPaper={plans}
          onSaved={() => {
            setDelivering(false);
            onChanged();
          }}
          onCancel={() => setDelivering(false)}
        />
      ) : (
        canDeliver && (
          <div className="trade-actions">
            <Button
              aria-label={t('ui.shipment.deliver_named', { name: stop.customer_name })}
              onPress={() => setDelivering(true)}
            >
              {t('ui.shipment.deliver')}
            </Button>
          </div>
        )
      )}
    </ListItem>
  );
}
