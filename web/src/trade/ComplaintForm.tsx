import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { SelectField, TextField } from '../kit';
import {
  createComplaint,
  listCustomers,
  readAll,
  updateComplaint,
  type Complaint,
  type ComplaintDetail,
  type NewComplaint,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState } from './parts';
import { ContainerField, GoodsFields, NONE, PointField, useGoods } from './references';
import {
  changedFields,
  COMPLAINT_KINDS,
  invalid,
  localDay,
  optional,
  SEVERITIES,
  type TradeAccess,
} from './support';

const idOf = (value: string) => (value === NONE ? null : value);

/** E85: the form of a complaint. A container alone is enough: it gives the lot of its last filling. */
export function ComplaintForm({
  workspaceId,
  complaint,
  access,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  /** `null` for a new complaint. */
  complaint: Complaint | null;
  access: TradeAccess;
  onSaved: (complaint: ComplaintDetail) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const goods = useGoods(workspaceId, access);
  const isNew = complaint === null;
  // The customer of a complaint does not change, so only a new one needs the list.
  const customers = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        isNew
          ? readAll((cursor) => listCustomers(workspaceId, { limit: 200, cursor }, signal))
          : Promise.resolve([]),
      [workspaceId, isNew],
    ),
  );
  const [customer, setCustomer] = useState(complaint?.customer_id ?? '');
  const [point, setPoint] = useState(complaint?.delivery_point_id ?? NONE);
  const [product, setProduct] = useState(complaint?.product_id ?? NONE);
  const [lot, setLot] = useState(complaint?.lot_id ?? NONE);
  const [container, setContainer] = useState(complaint?.container_id ?? NONE);
  const [kind, setKind] = useState(complaint?.kind ?? '');
  const [severity, setSeverity] = useState(complaint?.severity ?? 'medium');
  const [description, setDescription] = useState(complaint?.description ?? '');
  const startDay = complaint?.occurred_at ? localDay(complaint.occurred_at) : '';
  const [day, setDay] = useState(startDay);

  if (goods.status !== 'ready') return <LoadState load={goods} />;
  if (customers.status !== 'ready') return <LoadState load={customers} />;

  const send = () => {
    const occurred =
      day === startDay
        ? (complaint?.occurred_at ?? null)
        : day
          ? new Date(`${day}T00:00:00`).toISOString()
          : null;
    const body: NewComplaint = {
      customer_id: customer,
      delivery_point_id: idOf(point),
      product_id: idOf(product),
      lot_id: idOf(lot),
      container_id: idOf(container),
      kind,
      severity,
      description: optional(description),
      occurred_at: occurred,
    };
    void submit.save(
      () =>
        complaint
          ? updateComplaint(
              workspaceId,
              complaint,
              changedFields<NewComplaint>({ ...complaint }, body),
            )
          : createComplaint(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={
        complaint
          ? t('ui.purchasing.edit_named', { name: complaint.number })
          : t('ui.complaint.new')
      }
      once={isNew}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      {isNew && (
        <SelectField
          label={t('ui.customer.customer')}
          isRequired
          value={customer || null}
          onChange={(id) => {
            if (id === customer) return;
            setCustomer(id);
            setPoint(NONE);
          }}
          options={customers.data.map((item) => ({
            value: item.id,
            label: `${item.code} · ${item.legal_name}`,
          }))}
          {...invalid(error, '/customer_id', t)}
        />
      )}
      <PointField
        key={customer}
        workspaceId={workspaceId}
        customerId={customer}
        value={point}
        onChange={setPoint}
        {...invalid(error, '/delivery_point_id', t)}
      />
      <SelectField
        label={t('ui.complaint.kind')}
        isRequired
        value={kind || null}
        onChange={setKind}
        options={COMPLAINT_KINDS.map((value) => ({
          value,
          label: t(`ui.complaint.kind_${value}`),
        }))}
        {...invalid(error, '/kind', t)}
      />
      <SelectField
        label={t('ui.complaint.severity')}
        value={severity}
        onChange={setSeverity}
        options={SEVERITIES.map((value) => ({
          value,
          label: t(`ui.complaint.severity_${value}`),
        }))}
      />
      <p className="trade-muted">{t('ui.complaint.goods_hint')}</p>
      <GoodsFields
        goods={goods.data}
        product={product}
        lot={lot}
        productName={complaint?.product_name}
        lotCode={complaint?.lot_code}
        onChange={(next) => {
          setProduct(next.product);
          setLot(next.lot);
        }}
        productError={invalid(error, '/product_id', t)}
        lotError={invalid(error, '/lot_id', t)}
      />
      {access.can('field.view') && (
        <ContainerField
          workspaceId={workspaceId}
          value={container}
          onChange={(id) => {
            if (id === container) return;
            setContainer(id);
            // The server takes the lot of the new container.
            if (id !== NONE && container !== NONE) setLot(NONE);
          }}
          currentSerial={complaint?.container_serial}
          {...invalid(error, '/container_id', t)}
        />
      )}
      <TextField
        label={t('ui.purchasing.description')}
        value={description}
        onChange={setDescription}
        maxLength={4000}
        isRequired={kind === 'other'}
        {...invalid(error, '/description', t)}
      />
      <DayField
        label={t('ui.complaint.occurred_on')}
        value={day}
        onChange={setDay}
        {...invalid(error, '/occurred_at', t)}
      />
    </FormFrame>
  );
}
