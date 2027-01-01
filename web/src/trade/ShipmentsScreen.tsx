import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { DataTable, SelectField, StateView, StatusBadge } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { NEW_SHIPMENT_HASH, shipmentHash } from '../shell/screenLinks';
import { usePages } from './hooks';
import { listShipments } from './operationsApi';
import { DayField, LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { ownOnly, plansTrips, SHIPMENT_STATUSES, type TradeAccess } from './support';

/** E70: the trips, newest first. A driver gets the own trips. */
export function ShipmentsScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const trips = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listShipments(
          workspaceId,
          {
            status: status === 'all' ? undefined : status,
            planned_from: from,
            planned_until: until,
            cursor,
          },
          signal,
        ),
      [workspaceId, status, from, until],
    ),
  );
  const own = !access.can('delivery.perform') && ownOnly(access);
  return (
    <TradePage
      title={t('ui.shipment.title')}
      description={own ? t('ui.shipment.own_only') : undefined}
      actions={
        access.canWrite &&
        plansTrips(access) && (
          <TextLink look="button" href={NEW_SHIPMENT_HASH}>
            {t('ui.shipment.new')}
          </TextLink>
        )
      }
    >
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...SHIPMENT_STATUSES.map((value) => ({
              value,
              label: t(`ui.shipment.status_${value}`),
            })),
          ]}
        />
        <DayField label={t('ui.complaint.from')} value={from} onChange={setFrom} />
        <DayField label={t('ui.complaint.until')} value={until} onChange={setUntil} />
      </div>
      {trips.status !== 'ready' ? (
        <LoadState load={trips} />
      ) : (
        <DataTable
          aria-label={t('ui.shipment.title')}
          rows={trips.data}
          emptyState={<StateView kind="empty" title={t('ui.shipment.empty')} />}
          columns={[
            {
              id: 'number',
              header: t('ui.shipment.number'),
              isRowHeader: true,
              render: (row) => <TextLink href={shipmentHash(row.id)}>{row.number}</TextLink>,
            },
            {
              id: 'day',
              header: t('ui.shipment.planned_on'),
              render: (row) => formatDay(row.planned_on, locale),
            },
            {
              id: 'vehicle',
              header: t('ui.shipment.vehicle'),
              render: (row) => row.vehicle_plate ?? '—',
            },
            {
              id: 'stops',
              header: t('ui.shipment.stops'),
              numeric: true,
              render: (row) => formatNumber(row.stops.length),
            },
            {
              id: 'packages',
              header: t('ui.shipment.packages'),
              numeric: true,
              render: (row) => formatNumber(row.cargo.packages),
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => (
                <>
                  <RecordStatus of="shipment" status={row.status} />
                  {row.warnings.some((code) => code.startsWith('over_')) && (
                    <StatusBadge tone="warning" label={t('ui.shipment.over_capacity')} />
                  )}
                </>
              ),
            },
          ]}
        />
      )}
      <MoreButton pages={trips} />
    </TradePage>
  );
}
