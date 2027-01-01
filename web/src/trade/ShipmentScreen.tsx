import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Heading, List, TextLink } from '../kit/Elements/Elements';
import { SHIPMENTS_HASH } from '../shell/screenLinks';
import { useLoad } from './hooks';
import { getShipment, stepShipment, type Shipment } from './operationsApi';
import { Facts, LoadState, ReasonForm, RecordStatus, StaleDraft, TradePage } from './parts';
import { usePeople } from './people';
import { ShipmentCloseForm } from './ShipmentCloseForm';
import { ShipmentForm } from './ShipmentForm';
import { ShipmentStopCard } from './ShipmentStopCard';
import { plansTrips, type TradeAccess } from './support';

type Action = 'load' | 'depart' | 'return' | 'close' | 'edit' | 'cancel';

/** The steps to offer. The server decides again. */
function actionsOf(trip: Shipment, access: TradeAccess): Action[] {
  if (!access.canWrite || !access.can('delivery.perform')) return [];
  const plans = plansTrips(access);
  const actions: Action[] = [];
  if (trip.status === 'planned') actions.push('load');
  if (trip.status === 'loading') actions.push('depart');
  if (trip.status === 'in_transit') actions.push('return');
  if (trip.status === 'returned' && plans) actions.push('close');
  if (plans && (trip.status === 'planned' || trip.status === 'loading')) {
    actions.push('edit', 'cancel');
  }
  return actions;
}

/** E70: one trip with its stops, from the plan to the count at the end. */
export function ShipmentScreen({
  workspaceId,
  shipmentId,
  access,
}: {
  workspaceId: string;
  shipmentId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<Action | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getShipment(workspaceId, shipmentId, signal),
      [workspaceId, shipmentId],
    ),
  );
  const back = <TextLink href={SHIPMENTS_HASH}>{t('ui.shipment.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.shipment.trip')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const trip = load.data;
  const actions = actionsOf(trip, access);
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form = {
    workspaceId,
    trip,
    onCancel: () => close(null, notice === 'stale'),
    onStale: () => setNotice('stale'),
  };
  const time = (value: string | null | undefined) => value && formatDateTime(value, locale);
  return (
    <TradePage title={trip.number} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {trip.warnings.map((code) => (
        <Callout key={code} tone="warning" title={t(`ui.shipment.warning_${code}`)} />
      ))}
      {open === 'edit' ? (
        <ShipmentForm {...form} access={access} onSaved={() => close('saved')} />
      ) : open === 'close' ? (
        <ShipmentCloseForm {...form} onDone={() => close('saved')} />
      ) : open ? (
        <ReasonForm
          key={open}
          title={t(`ui.shipment.step_${open}`)}
          hint={t(`ui.shipment.hint_${open}`)}
          reason={open === 'cancel' ? 'required' : undefined}
          write={(reason) => stepShipment(workspaceId, trip, { action: open, reason })}
          onDone={() => close('saved')}
          onStale={form.onStale}
          onCancel={form.onCancel}
        />
      ) : (
        actions.length > 0 && (
          <div className="trade-actions">
            {actions.map((action) => (
              <Button
                key={action}
                variant={
                  action === 'cancel' ? 'destructive' : action === 'edit' ? 'secondary' : 'primary'
                }
                onPress={() => {
                  setNotice(null);
                  setOpen(action);
                }}
              >
                {t(action === 'edit' ? 'ui.purchasing.edit' : `ui.shipment.step_${action}`)}
              </Button>
            ))}
          </div>
        )
      )}
      {open !== 'edit' && (
        <>
          <Facts
            fields={[
              [
                t('ui.purchasing.status'),
                <RecordStatus key="status" of="shipment" status={trip.status} />,
              ],
              [t('ui.shipment.planned_on'), formatDay(trip.planned_on, locale)],
              [t('ui.shipment.vehicle'), trip.vehicle_plate],
              [t('ui.shipment.driver'), trip.driver_id && people.name(trip.driver_id)],
              [t('ui.shipment.packages'), formatNumber(trip.cargo.packages)],
              [t('ui.shipment.kegs'), formatNumber(trip.cargo.kegs)],
              [t('ui.shipment.volume'), formatNumber(trip.cargo.volume_l)],
              [t('ui.shipment.weight'), formatNumber(trip.cargo.weight_kg)],
              [t('ui.shipment.departed_at'), time(trip.departed_at)],
              [t('ui.shipment.returned_at'), time(trip.returned_at)],
              [
                t('ui.shipment.closed_at'),
                trip.closed_at && `${time(trip.closed_at)} · ${people.name(trip.closed_by)}`,
              ],
              [
                t('ui.shipment.difference'),
                trip.difference > 0 ? formatNumber(trip.difference) : null,
              ],
              [t('ui.shipment.difference_reason'), trip.difference_reason],
              [t('ui.sales_order.cancel_reason'), trip.cancel_reason],
              [t('ui.purchasing.notes'), trip.notes],
            ]}
          />
          <section className="trade-section">
            <Heading level={2}>{t('ui.shipment.stops')}</Heading>
            {trip.stops.length === 0 ? (
              <p className="trade-muted">{t('ui.shipment.no_stops')}</p>
            ) : (
              <List className="trade-cards">
                {trip.stops.map((stop) => (
                  <ShipmentStopCard
                    key={stop.id}
                    workspaceId={workspaceId}
                    trip={trip}
                    stop={stop}
                    access={access}
                    canWork={access.canWrite && access.can('delivery.perform') && open === null}
                    onChanged={load.reload}
                  />
                ))}
              </List>
            )}
          </section>
        </>
      )}
    </TradePage>
  );
}
