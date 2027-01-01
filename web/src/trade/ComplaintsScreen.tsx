import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import {
  COMPLAINT_REPORT_HASH,
  complaintHash,
  complaintsHash,
  RETURNS_HASH,
} from '../shell/screenLinks';
import { listComplaints } from './api';
import { ComplaintForm } from './ComplaintForm';
import { usePages } from './hooks';
import { LoadState, MoreButton, RecordStatus, SeverityBadge, TradePage } from './parts';
import {
  COMPLAINT_KINDS,
  COMPLAINT_STATUSES,
  ownOnly,
  seesCustomers,
  SEVERITIES,
  type TradeAccess,
} from './support';

/** E85: the complaints, newest first. */
export function ComplaintsScreen({
  workspaceId,
  access,
  customerId,
  lotId,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  /** The `customer` and `lot` query parameters. */
  customerId?: string;
  lotId?: string;
  onOpen: (complaintId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [severity, setSeverity] = useState('all');
  const [creating, setCreating] = useState(false);
  const complaints = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) => {
        const one = (value: string) => (value === 'all' ? undefined : value);
        return listComplaints(
          workspaceId,
          {
            status: one(status),
            kind: one(kind),
            severity: one(severity),
            customer_id: customerId,
            lot_id: lotId,
            cursor,
          },
          signal,
        );
      },
      [workspaceId, status, kind, severity, customerId, lotId],
    ),
  );
  // A complaint names a customer, so the form needs the customer list.
  const canCreate = access.canWrite && access.can('complaints.create') && seesCustomers(access);
  const filter = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    values: readonly string[],
    prefix: string,
  ) => (
    <SelectField
      label={label}
      value={value}
      onChange={onChange}
      options={[
        { value: 'all', label: t('ui.purchasing.all') },
        ...values.map((item) => ({ value: item, label: t(`ui.complaint.${prefix}_${item}`) })),
      ]}
    />
  );
  return (
    <TradePage
      title={t('ui.complaint.title')}
      description={ownOnly(access) ? t('ui.complaint.own_only') : undefined}
      actions={
        <>
          {(customerId || lotId) && (
            <TextLink href={complaintsHash()}>{t('ui.complaint.show_all')}</TextLink>
          )}
          <TextLink href={RETURNS_HASH}>{t('ui.customer_return.title')}</TextLink>
          <TextLink href={COMPLAINT_REPORT_HASH}>{t('ui.complaint.report')}</TextLink>
          {canCreate && !creating && (
            <Button onPress={() => setCreating(true)}>{t('ui.complaint.new')}</Button>
          )}
        </>
      }
    >
      {creating && (
        <ComplaintForm
          workspaceId={workspaceId}
          complaint={null}
          access={access}
          onSaved={(complaint) => onOpen(complaint.id)}
          onCancel={() => setCreating(false)}
          onStale={() => setCreating(false)}
        />
      )}
      <div className="trade-filters">
        {filter(t('ui.purchasing.status'), status, setStatus, COMPLAINT_STATUSES, 'status')}
        {filter(t('ui.complaint.kind'), kind, setKind, COMPLAINT_KINDS, 'kind')}
        {filter(t('ui.complaint.severity'), severity, setSeverity, SEVERITIES, 'severity')}
      </div>
      {complaints.status !== 'ready' ? (
        <LoadState load={complaints} />
      ) : (
        <DataTable
          aria-label={t('ui.complaint.title')}
          rows={complaints.data}
          emptyState={<StateView kind="empty" title={t('ui.complaint.empty')} />}
          columns={[
            {
              id: 'number',
              header: t('ui.complaint.number'),
              isRowHeader: true,
              render: (row) => <TextLink href={complaintHash(row.id)}>{row.number}</TextLink>,
            },
            {
              id: 'kind',
              header: t('ui.complaint.kind'),
              render: (row) => t(`ui.complaint.kind_${row.kind}`),
            },
            {
              id: 'customer',
              header: t('ui.customer.customer'),
              render: (row) => row.customer_name ?? t('ui.complaint.customer_hidden'),
            },
            {
              id: 'goods',
              header: t('ui.finished_stock.product'),
              render: (row) =>
                [row.product_name, row.lot_code, row.container_serial]
                  .filter((text) => text)
                  .join(' · ') || '—',
            },
            {
              id: 'severity',
              header: t('ui.complaint.severity'),
              render: (row) => <SeverityBadge severity={row.severity} />,
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <RecordStatus of="complaint" status={row.status} />,
            },
            {
              id: 'reported',
              header: t('ui.complaint.reported_at'),
              render: (row) => formatDateTime(row.reported_at, locale),
            },
          ]}
        />
      )}
      <MoreButton pages={complaints} />
    </TradePage>
  );
}
