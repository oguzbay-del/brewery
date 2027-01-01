import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { SERVICE_EQUIPMENT_HASH } from '../shell/screenLinks';
import { EquipmentForm } from './EquipmentForm';
import { FileLink } from './files';
import { HandoverForm } from './HandoverForm';
import { useLoad } from './hooks';
import { getEquipment } from './operationsApi';
import { Facts, LoadState, RecordStatus, StaleDraft, TradePage } from './parts';
import { seesCustomers, type TradeAccess } from './support';

type Action = 'assign' | 'return' | 'edit';

/** E82: one equipment card with its place and its handover records. */
export function EquipmentScreen({
  workspaceId,
  equipmentId,
  access,
}: {
  workspaceId: string;
  equipmentId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [open, setOpen] = useState<Action | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getEquipment(workspaceId, equipmentId, signal),
      [workspaceId, equipmentId],
    ),
  );
  const back = <TextLink href={SERVICE_EQUIPMENT_HASH}>{t('ui.service.equipment')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.service.equipment_one')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const card = load.data;
  const actions: Action[] = [];
  // Field sales does not change an equipment at a customer of somebody else: it has no place here.
  const foreign = card.status === 'assigned' && !card.place;
  if (access.canWrite && access.can('service.manage') && !foreign) {
    // The form needs the list of the customers.
    if (card.status === 'in_stock' && seesCustomers(access)) actions.push('assign');
    if (card.status === 'assigned') actions.push('return');
    actions.push('edit');
  }
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form = {
    workspaceId,
    card,
    onCancel: () => close(null, notice === 'stale'),
    onStale: () => setNotice('stale'),
  };
  const customerOf = (assignment: string) =>
    card.assignments.find((item) => item.assignment_id === assignment)?.customer_name;
  return (
    <TradePage title={`${card.code} · ${card.name}`} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open === 'edit' ? (
        <EquipmentForm {...form} onSaved={() => close('saved')} />
      ) : open ? (
        <HandoverForm
          key={open}
          {...form}
          kind={open}
          access={access}
          onDone={() => close('saved')}
        />
      ) : (
        actions.length > 0 && (
          <div className="trade-actions">
            {actions.map((action) => (
              <Button
                key={action}
                variant={action === 'edit' ? 'secondary' : 'primary'}
                onPress={() => {
                  setNotice(null);
                  setOpen(action);
                }}
              >
                {t(action === 'edit' ? 'ui.purchasing.edit' : `ui.service.step_${action}`)}
              </Button>
            ))}
          </div>
        )
      )}
      <Facts
        fields={[
          [
            t('ui.purchasing.status'),
            <RecordStatus key="status" of="equipment" status={card.status} />,
          ],
          [t('ui.service.equipment_kind'), t(`ui.service.kind_${card.kind}`)],
          [t('ui.service.serial_number'), card.serial_number],
          [t('ui.service.qr_code'), card.qr_code],
          [t('ui.customer.customer'), card.place?.customer_name],
          [t('ui.sales_order.delivery_point'), card.place?.delivery_point_name],
          [
            t('ui.keg_tracking.since'),
            card.place && formatDateTime(card.place.assigned_at, locale),
          ],
          [t('ui.purchasing.notes'), card.notes],
        ]}
      />
      <section className="trade-section">
        <Heading level={2}>{t('ui.service.handovers')}</Heading>
        {card.handovers.length === 0 ? (
          <p className="trade-muted">{t('ui.service.no_handovers')}</p>
        ) : (
          <List className="trade-lines">
            {card.handovers.map((record) => (
              <ListItem key={record.id} className="trade-line">
                <strong>{record.record_number}</strong>
                <span>{t(`ui.service.handover_${record.kind}`)}</span>
                <span>{formatDateTime(record.handed_over_at, locale)}</span>
                {[
                  customerOf(record.assignment_id),
                  record.condition,
                  record.signer_name,
                  record.unsigned_reason,
                ]
                  .filter((text) => text)
                  .map((text, index) => (
                    <span key={index}>{text}</span>
                  ))}
                {record.signature_file_id && (
                  <FileLink
                    workspaceId={workspaceId}
                    fileId={record.signature_file_id}
                    label={`${t('ui.shipment.signature')} ${record.record_number}`}
                  />
                )}
                {record.photo_file_id && (
                  <FileLink
                    workspaceId={workspaceId}
                    fileId={record.photo_file_id}
                    label={`${t('ui.service.photo')} ${record.record_number}`}
                  />
                )}
              </ListItem>
            ))}
          </List>
        )}
      </section>
    </TradePage>
  );
}
