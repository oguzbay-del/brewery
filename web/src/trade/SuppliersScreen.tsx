import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, DataTable, SearchField, SelectField, StateView } from '../kit';
import { List, ListItem, TextLink } from '../kit/Elements/Elements';
import { supplierHash } from '../shell/screenLinks';
import { listExpiringDocuments, listSuppliers } from './api';
import { useLoad, usePages } from './hooks';
import { LoadState, MoreButton, SupplierStatus, TradePage } from './parts';
import { SupplierForm } from './SupplierForm';
import { SUPPLIER_STATUSES, today, type TradeAccess } from './support';

/** Documents that expired or expire soon. A failed load shows nothing: the list is a hint. */
function ExpiringDocuments({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  const locale = useLocale();
  const documents = useLoad(
    useCallback((signal: AbortSignal) => listExpiringDocuments(workspaceId, signal), [workspaceId]),
  );
  if (documents.status !== 'ready' || documents.data.length === 0) return null;
  const day = today();
  return (
    <Callout tone="warning" title={t('ui.purchasing.expiring_documents')}>
      <List>
        {documents.data.map((document) => (
          <ListItem key={document.id}>
            <TextLink href={supplierHash(document.supplier_id)}>{document.supplier_name}</TextLink>
            {' · '}
            {document.title}
            {document.expires_on &&
              ` · ${t(
                document.expires_on < day
                  ? 'ui.purchasing.expired_on'
                  : 'ui.purchasing.expires_on_day',
                { date: formatDay(document.expires_on, locale) },
              )}`}
          </ListItem>
        ))}
      </List>
    </Callout>
  );
}

/** E73: the supplier list. */
export function SuppliersScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (supplierId: string) => void;
}) {
  const t = useTranslate();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [creating, setCreating] = useState(false);
  const suppliers = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listSuppliers(
          workspaceId,
          { q, status: status === 'all' ? undefined : status, cursor },
          signal,
        ),
      [workspaceId, q, status],
    ),
  );
  const canManage = access.canWrite && access.can('purchasing.manage');

  return (
    <TradePage
      title={t('ui.purchasing.title_suppliers')}
      actions={
        canManage &&
        !creating && (
          <Button onPress={() => setCreating(true)}>{t('ui.purchasing.new_supplier')}</Button>
        )
      }
    >
      {creating && (
        <SupplierForm
          workspaceId={workspaceId}
          supplier={null}
          onSaved={(supplier) => onOpen(supplier.id)}
          onCancel={() => setCreating(false)}
          onStale={() => setCreating(false)}
        />
      )}
      <ExpiringDocuments workspaceId={workspaceId} />
      <div className="trade-filters">
        <SearchField
          label={t('ui.purchasing.search')}
          clearLabel={t('ui.purchasing.clear')}
          value={text}
          onChange={setText}
          onSubmit={(value) => setQ(value.trim())}
          onClear={() => setQ('')}
        />
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...SUPPLIER_STATUSES.map((value) => ({
              value,
              label: t(`ui.purchasing.status_${value}`),
            })),
          ]}
        />
      </div>
      {suppliers.status !== 'ready' ? (
        <LoadState load={suppliers} />
      ) : (
        <DataTable
          aria-label={t('ui.purchasing.title_suppliers')}
          rows={suppliers.data}
          emptyState={<StateView kind="empty" title={t('ui.purchasing.empty_suppliers')} />}
          columns={[
            { id: 'code', header: t('ui.purchasing.code'), render: (row) => row.code },
            {
              id: 'name',
              header: t('ui.purchasing.legal_name'),
              isRowHeader: true,
              render: (row) => <TextLink href={supplierHash(row.id)}>{row.legal_name}</TextLink>,
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <SupplierStatus status={row.status} />,
            },
            { id: 'city', header: t('ui.purchasing.city'), render: (row) => row.city ?? '—' },
            {
              id: 'currency',
              header: t('ui.purchasing.currency'),
              render: (row) => row.currency,
            },
            {
              id: 'term',
              header: t('ui.purchasing.payment_term_days'),
              numeric: true,
              render: (row) => row.payment_term_days,
            },
          ]}
        />
      )}
      <MoreButton pages={suppliers} />
    </TradePage>
  );
}
