import { useCallback } from 'react';
import { useTranslate } from '../i18n/useText';
import { SelectField } from '../kit';
import { readAll } from './api';
import { useLoad } from './hooks';
import { listEquipment } from './operationsApi';
import { LoadState } from './parts';
import { CustomerField, NONE, PointField } from './references';
import { invalid, seesCustomers, withCurrent, type TradeAccess } from './support';

export interface ServicePlace {
  customer: string;
  point: string;
  equipment: string;
}

/**
 * The customer, the delivery point and the equipment of a ticket or a cleaning plan. A technician
 * cannot read the customers, so the form then offers the customers that have equipment.
 */
export function PlaceFields({
  workspaceId,
  access,
  value,
  onChange,
  saved,
  error,
}: {
  workspaceId: string;
  access: TradeAccess;
  value: ServicePlace;
  onChange: (next: ServicePlace) => void;
  /** The saved record: its customer does not change. */
  saved?: {
    customer_name: string;
    delivery_point_name?: string | null;
  } | null;
  error: unknown;
}) {
  const t = useTranslate();
  const equipment = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) =>
          listEquipment(workspaceId, { status: 'assigned', limit: 200, cursor }, signal),
        ),
      [workspaceId],
    ),
  );
  if (equipment.status !== 'ready') return <LoadState load={equipment} />;
  const known = new Map(
    equipment.data.flatMap((item) =>
      item.place ? [[item.place.customer_id, item.place.customer_name] as const] : [],
    ),
  );
  const { customer } = value;
  const reads = seesCustomers(access);
  return (
    <>
      {saved ? (
        <p>{`${t('ui.customer.customer')}: ${saved.customer_name}`}</p>
      ) : (
        <CustomerField
          workspaceId={workspaceId}
          access={access}
          value={customer}
          onChange={(id) => onChange({ customer: id, point: NONE, equipment: NONE })}
          fallback={[...known].map(([id, label]) => ({ value: id, label }))}
          isRequired
          {...invalid(error, '/customer_id', t)}
        />
      )}
      {reads && (
        <PointField
          key={customer}
          workspaceId={workspaceId}
          customerId={customer}
          value={value.point}
          onChange={(point) => onChange({ ...value, point })}
          currentName={saved?.delivery_point_name}
          {...invalid(error, '/delivery_point_id', t)}
        />
      )}
      <SelectField
        label={t('ui.service.equipment_one')}
        value={value.equipment}
        onChange={(id) => onChange({ ...value, equipment: id })}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.service.no_equipment') },
            ...equipment.data
              .filter((item) => item.place?.customer_id === customer)
              .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
          ],
          value.equipment,
          t('ui.purchasing.selected_record'),
        )}
        {...invalid(error, '/equipment_id', t)}
      />
    </>
  );
}
