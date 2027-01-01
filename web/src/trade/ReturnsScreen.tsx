import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { complaintsHash, returnHash } from '../shell/screenLinks';
import { listReturns } from './api';
import { usePages } from './hooks';
import { LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { ReturnForm } from './ReturnForm';
import { ownOnly, RETURN_STATUSES, seesCustomers, type TradeAccess } from './support';

/** E87: the customer returns, newest first. */
export function ReturnsScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (returnId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('all');
  const [creating, setCreating] = useState(false);
  const returns = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listReturns(workspaceId, { status: status === 'all' ? undefined : status, cursor }, signal),
      [workspaceId, status],
    ),
  );
  const canCreate = access.canWrite && access.can('complaints.return') && seesCustomers(access);
  return (
    <TradePage
      title={t('ui.customer_return.title')}
      description={t(ownOnly(access) ? 'ui.customer_return.own_only' : 'ui.customer_return.body')}
      actions={
        <>
          <TextLink href={complaintsHash()}>{t('ui.complaint.title')}</TextLink>
          {canCreate && !creating && (
            <Button onPress={() => setCreating(true)}>{t('ui.customer_return.new')}</Button>
          )}
        </>
      }
    >
      {creating && (
        <ReturnForm
          workspaceId={workspaceId}
          record={null}
          access={access}
          onSaved={(row) => onOpen(row.id)}
          onCancel={() => setCreating(false)}
          onStale={() => setCreating(false)}
        />
      )}
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...RETURN_STATUSES.map((value) => ({
              value,
              label: t(`ui.customer_return.status_${value}`),
            })),
          ]}
        />
      </div>
      {returns.status !== 'ready' ? (
        <LoadState load={returns} />
      ) : (
        <DataTable
          aria-label={t('ui.customer_return.title')}
          rows={returns.data}
          emptyState={<StateView kind="empty" title={t('ui.customer_return.empty')} />}
          columns={[
            {
              id: 'number',
              header: t('ui.customer_return.number'),
              isRowHeader: true,
              render: (row) => <TextLink href={returnHash(row.id)}>{row.number}</TextLink>,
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
                row.lines
                  .map(
                    (line) =>
                      `${formatNumber(line.quantity_expected)} × ${
                        line.product_name ?? line.lot_code ?? t('ui.complaint.unknown')
                      }`,
                  )
                  .join(', '),
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <RecordStatus of="customer_return" status={row.status} />,
            },
            {
              id: 'expected',
              header: t('ui.customer_return.expected_on'),
              render: (row) => (row.expected_on ? formatDay(row.expected_on, locale) : '—'),
            },
            {
              id: 'received',
              header: t('ui.customer_return.received_at'),
              render: (row) => (row.received_at ? formatDateTime(row.received_at, locale) : '—'),
            },
          ]}
        />
      )}
      <MoreButton pages={returns} />
    </TradePage>
  );
}
