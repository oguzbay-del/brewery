import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import type { SalesOrder, SalesOrderCopy } from './api';
import { useSubmit } from './hooks';
import { DayField, FormFrame } from './parts';
import { NONE, PointField } from './references';
import { invalid, optional } from './support';

/** Makes a new draft from an order or from a template, with the list prices of today. */
export function OrderCopyForm({
  workspaceId,
  customerId,
  title,
  hint,
  emptyPointLabel,
  write,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  customerId: string;
  title: string;
  hint: string;
  emptyPointLabel?: string;
  write: (body: SalesOrderCopy, key: string) => Promise<SalesOrder>;
  onSaved: (order: SalesOrder) => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [requested, setRequested] = useState('');
  const [point, setPoint] = useState(NONE);
  const send = async () => {
    const body: SalesOrderCopy = {
      requested_date: optional(requested),
      delivery_point_id: point === NONE ? null : point,
    };
    const done = await submit.run(() => write(body, submit.keyFor(body)));
    if (done) onSaved(done.value);
  };
  return (
    <FormFrame
      title={title}
      saveLabel={t('ui.sales_order.create_draft')}
      once
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{hint}</p>
      <DayField
        label={t('ui.sales_order.requested_date')}
        value={requested}
        onChange={setRequested}
        {...invalid(submit.error, '/requested_date', t)}
      />
      <PointField
        workspaceId={workspaceId}
        customerId={customerId}
        value={point}
        onChange={setPoint}
        emptyLabel={emptyPointLabel}
        {...invalid(submit.error, '/delivery_point_id', t)}
      />
    </FormFrame>
  );
}
