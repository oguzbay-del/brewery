import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, Checkbox, NumberField, StatusBadge, TextField } from '../kit';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import {
  createDeliveryPoint,
  listDeliveryPoints,
  updateDeliveryPoint,
  type DeliveryPoint,
  type NewDeliveryPoint,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { FormFrame, LoadState, StaleDraft } from './parts';
import { changedFields, invalid, optional, optionalNumber } from './support';

function bodyOf(point: DeliveryPoint): Required<NewDeliveryPoint> {
  return {
    name: point.name,
    address: point.address ?? null,
    district: point.district ?? null,
    city: point.city ?? null,
    latitude: point.latitude ?? null,
    longitude: point.longitude ?? null,
    window_from: point.window_from ?? null,
    window_to: point.window_to ?? null,
    entry_note: point.entry_note ?? null,
    active: point.active,
  };
}

function PointForm({
  workspaceId,
  customerId,
  point,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  customerId: string;
  /** `null` for a new point. */
  point: DeliveryPoint | null;
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [name, setName] = useState(point?.name ?? '');
  const [address, setAddress] = useState(point?.address ?? '');
  const [district, setDistrict] = useState(point?.district ?? '');
  const [city, setCity] = useState(point?.city ?? '');
  const [latitude, setLatitude] = useState(point?.latitude ?? Number.NaN);
  const [longitude, setLongitude] = useState(point?.longitude ?? Number.NaN);
  const [from, setFrom] = useState(point?.window_from ?? '');
  const [to, setTo] = useState(point?.window_to ?? '');
  const [note, setNote] = useState(point?.entry_note ?? '');
  const [active, setActive] = useState(point?.active ?? true);

  const send = () => {
    const body: NewDeliveryPoint = {
      name: name.trim(),
      address: optional(address),
      district: optional(district),
      city: optional(city),
      latitude: optionalNumber(latitude),
      longitude: optionalNumber(longitude),
      window_from: optional(from),
      window_to: optional(to),
      entry_note: optional(note),
      active,
    };
    void submit.save(
      () =>
        point
          ? updateDeliveryPoint(workspaceId, point, changedFields(bodyOf(point), body))
          : createDeliveryPoint(workspaceId, customerId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(point ? 'ui.customer.edit_point' : 'ui.customer.new_point')}
      submit={submit}
      once
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <TextField
        label={t('ui.purchasing.address')}
        value={address}
        onChange={setAddress}
        maxLength={500}
      />
      <TextField
        label={t('ui.customer.district')}
        value={district}
        onChange={setDistrict}
        maxLength={100}
      />
      <TextField label={t('ui.purchasing.city')} value={city} onChange={setCity} maxLength={100} />
      <NumberField
        label={t('ui.customer.latitude')}
        description={t('ui.customer.position_hint')}
        minValue={-90}
        maxValue={90}
        value={latitude}
        onChange={setLatitude}
        formatOptions={{ maximumFractionDigits: 6 }}
        {...invalid(error, '/latitude', t)}
      />
      <NumberField
        label={t('ui.customer.longitude')}
        minValue={-180}
        maxValue={180}
        value={longitude}
        onChange={setLongitude}
        formatOptions={{ maximumFractionDigits: 6 }}
        {...invalid(error, '/longitude', t)}
      />
      <TextField
        type="time"
        label={t('ui.customer.window_from')}
        value={from}
        onChange={setFrom}
        {...invalid(error, '/window_from', t)}
      />
      <TextField
        type="time"
        label={t('ui.customer.window_to')}
        value={to}
        onChange={setTo}
        {...invalid(error, '/window_to', t)}
      />
      <TextField
        label={t('ui.customer.entry_note')}
        value={note}
        onChange={setNote}
        maxLength={1000}
      />
      <Checkbox label={t('ui.purchasing.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

/** E65: the places that get the goods of a customer. */
export function DeliveryPoints({
  workspaceId,
  customerId,
  canManage,
}: {
  workspaceId: string;
  customerId: string;
  canManage: boolean;
}) {
  const t = useTranslate();
  const [editing, setEditing] = useState<{ point: DeliveryPoint | null } | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const points = useLoad(
    useCallback(
      (signal: AbortSignal) => listDeliveryPoints(workspaceId, customerId, signal),
      [workspaceId, customerId],
    ),
  );
  const open = (point: DeliveryPoint | null) => {
    setNotice(null);
    setEditing({ point });
  };
  const close = (next: 'saved' | null, reload = next !== null) => {
    setEditing(null);
    setNotice(next);
    if (reload) points.reload();
  };
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.customer.delivery_points')}</Heading>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {editing && (
        <PointForm
          key={editing.point?.id ?? 'new'}
          workspaceId={workspaceId}
          customerId={customerId}
          point={editing.point}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      )}
      {points.status !== 'ready' ? (
        <LoadState load={points} />
      ) : points.data.length === 0 ? (
        <p className="trade-muted">{t('ui.customer.empty_points')}</p>
      ) : (
        <List className="trade-lines">
          {points.data.map((point) => (
            <ListItem key={point.id} className="trade-line">
              <strong>{point.name}</strong>
              {!point.active && <StatusBadge tone="neutral" label={t('ui.purchasing.inactive')} />}
              {[point.address, point.district, point.city].some((text) => text) && (
                <span>
                  {[point.address, point.district, point.city].filter((text) => text).join(', ')}
                </span>
              )}
              {(point.window_from || point.window_to) && (
                <span>
                  {t('ui.customer.window', {
                    from: point.window_from ?? '—',
                    to: point.window_to ?? '—',
                  })}
                </span>
              )}
              {point.entry_note && <span>{point.entry_note}</span>}
              {canManage && !editing && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t('ui.purchasing.edit_named', { name: point.name })}
                  onPress={() => open(point)}
                >
                  {t('ui.purchasing.edit')}
                </Button>
              )}
            </ListItem>
          ))}
        </List>
      )}
      {canManage && !editing && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => open(null)}>
            {t('ui.customer.new_point')}
          </Button>
        </div>
      )}
    </section>
  );
}
