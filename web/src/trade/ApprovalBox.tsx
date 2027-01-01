import { useCallback } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, StateView } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import {
  customerKegsHash,
  purchaseOrderHash,
  returnHash,
  salesOrderHash,
} from '../shell/screenLinks';
import { listApprovals, type Approval } from './api';
import { useLoad } from './hooks';
import { LoadState } from './parts';
import './trade.css';

/** The screen that takes the decision. A lost keg is decided on the screen of the kegs. */
function approvalHash(item: Approval): string {
  switch (item.kind) {
    case 'purchase_order':
      return purchaseOrderHash(item.id);
    case 'sales_order':
      return salesOrderHash(item.id);
    case 'customer_return':
      return returnHash(item.id);
    default:
      return customerKegsHash();
  }
}

/** E20: the purchasing and sales documents that wait for the user (#2280). */
export function ApprovalBox({
  workspaceId,
  go,
}: {
  workspaceId: string;
  go: (hash: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const load = useLoad(
    useCallback((signal: AbortSignal) => listApprovals(workspaceId, signal), [workspaceId]),
  );
  return (
    <section className="trade-page" aria-label={t('ui.approval_box.title')}>
      <Heading level={2}>{t('ui.approval_box.title')}</Heading>
      <p className="trade-muted">{t('ui.approval_box.body')}</p>
      {load.status !== 'ready' ? (
        <LoadState load={load} />
      ) : load.data.items.length === 0 ? (
        <StateView kind="empty" title={t('ui.approval_box.empty')} />
      ) : (
        <DataTable
          aria-label={t('ui.approval_box.title')}
          rows={load.data.items}
          columns={[
            {
              id: 'number',
              header: t('ui.approval_box.document'),
              isRowHeader: true,
              render: (item) => item.number,
            },
            {
              id: 'kind',
              header: t('ui.approval_box.kind'),
              render: (item) => t(`ui.approval_box.kind_${item.kind}`),
            },
            {
              id: 'party',
              header: t('ui.approval_box.party'),
              render: (item) => item.party_name ?? '—',
            },
            {
              id: 'reason',
              header: t('ui.approval_box.reason'),
              render: (item) =>
                item.reasons.map((reason) => t(`ui.approval_box.reason_${reason}`)).join(', ') ||
                '—',
            },
            {
              id: 'requested_by',
              header: t('ui.approval_box.requested_by'),
              render: (item) => item.requested_by_name ?? t('ui.approval_box.unknown_person'),
            },
            {
              id: 'since',
              header: t('ui.approval_box.since'),
              render: (item) => formatDay(item.requested_at, locale),
            },
            {
              id: 'actions',
              header: t('ui.purchasing.actions'),
              render: (item) => (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={t('ui.approval_box.open_named', { number: item.number })}
                  onPress={() => go(approvalHash(item))}
                >
                  {t('ui.approval_box.open')}
                </Button>
              ),
            },
          ]}
        />
      )}
    </section>
  );
}
