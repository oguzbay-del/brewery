import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SearchField, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { SERVICE_CALENDAR_HASH, serviceEquipmentHash } from '../shell/screenLinks';
import { EquipmentForm } from './EquipmentForm';
import { usePages } from './hooks';
import { listEquipment } from './operationsApi';
import { LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { EQUIPMENT_KINDS, FREE_EQUIPMENT_STATUSES, type TradeAccess } from './support';

/** E82: the coolers, taps and other equipment that the customers use. */
export function EquipmentListScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (equipmentId: string) => void;
}) {
  const t = useTranslate();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('all');
  const cards = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listEquipment(
          workspaceId,
          {
            q,
            kind: kind === 'all' ? undefined : kind,
            status: status === 'all' ? undefined : status,
            cursor,
          },
          signal,
        ),
      [workspaceId, q, kind, status],
    ),
  );
  return (
    <TradePage
      title={t('ui.service.equipment')}
      actions={
        <>
          <TextLink href={SERVICE_CALENDAR_HASH}>{t('ui.service.title')}</TextLink>
          {access.canWrite && access.can('service.manage') && !adding && (
            <Button onPress={() => setAdding(true)}>{t('ui.service.new_equipment')}</Button>
          )}
        </>
      }
    >
      {adding && (
        <EquipmentForm
          workspaceId={workspaceId}
          card={null}
          onSaved={(card) => onOpen(card.id)}
          onCancel={() => setAdding(false)}
          onStale={() => setAdding(false)}
        />
      )}
      <div className="trade-filters">
        <SearchField
          label={t('ui.service.search_equipment')}
          clearLabel={t('ui.purchasing.clear')}
          value={text}
          onChange={setText}
          onSubmit={(value) => setQ(value.trim())}
          onClear={() => setQ('')}
        />
        <SelectField
          label={t('ui.service.equipment_kind')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...EQUIPMENT_KINDS.map((value) => ({ value, label: t(`ui.service.kind_${value}`) })),
          ]}
        />
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...(['assigned', ...FREE_EQUIPMENT_STATUSES] as const).map((value) => ({
              value,
              label: t(`ui.equipment.status_${value}`),
            })),
          ]}
        />
      </div>
      {cards.status !== 'ready' ? (
        <LoadState load={cards} />
      ) : (
        <DataTable
          aria-label={t('ui.service.equipment')}
          rows={cards.data}
          emptyState={<StateView kind="empty" title={t('ui.service.empty_equipment')} />}
          columns={[
            {
              id: 'code',
              header: t('ui.purchasing.code'),
              isRowHeader: true,
              render: (row) => <TextLink href={serviceEquipmentHash(row.id)}>{row.code}</TextLink>,
            },
            { id: 'name', header: t('ui.purchasing.name'), render: (row) => row.name },
            {
              id: 'kind',
              header: t('ui.service.equipment_kind'),
              render: (row) => t(`ui.service.kind_${row.kind}`),
            },
            {
              id: 'serial',
              header: t('ui.service.serial_number'),
              render: (row) => row.serial_number ?? '—',
            },
            {
              id: 'place',
              header: t('ui.customer.customer'),
              render: (row) => row.place?.customer_name ?? '—',
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <RecordStatus of="equipment" status={row.status} />,
            },
          ]}
        />
      )}
      <MoreButton pages={cards} />
    </TradePage>
  );
}
