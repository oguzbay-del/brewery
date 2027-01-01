import { useCallback } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { DataTable, StateView } from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { packagingOrderHash, PLANNING_HASH, planProductHash } from '../shell/screenLinks';
import { useLoad } from './hooks';
import { getAffectedOrders } from './operationsApi';
import { LoadState, TradePage } from './parts';
import { demandColumns } from './planColumns';
import type { TradeAccess } from './support';

/** E81: what is late, and the orders that miss packages because of it. */
export function AffectedOrdersScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const load = useLoad(
    useCallback((signal: AbortSignal) => getAffectedOrders(workspaceId, signal), [workspaceId]),
  );
  return (
    <TradePage
      title={t('ui.planning.affected')}
      description={t('ui.planning.affected_body')}
      actions={<TextLink href={PLANNING_HASH}>{t('ui.planning.title')}</TextLink>}
    >
      {load.status !== 'ready' ? (
        <LoadState load={load} />
      ) : (
        <>
          <DataTable
            aria-label={t('ui.planning.affected')}
            rows={load.data.orders.map((row, index) => ({ ...row, id: index }))}
            emptyState={<StateView kind="empty" title={t('ui.planning.empty_affected')} />}
            columns={demandColumns(t, locale, true)}
          />
          <section className="trade-section">
            <Heading level={2}>{t('ui.planning.late_supply_title')}</Heading>
            <DataTable
              aria-label={t('ui.planning.late_supply_title')}
              rows={load.data.late.map((row, index) => ({ ...row, id: index }))}
              emptyState={<StateView kind="empty" title={t('ui.planning.empty_late')} />}
              columns={[
                {
                  id: 'source',
                  header: t('ui.planning.source'),
                  isRowHeader: true,
                  render: (row) =>
                    row.packaging_order_id && access.can('packaging.view') ? (
                      <TextLink href={packagingOrderHash(row.packaging_order_id)}>
                        {row.batch_code ?? t('ui.planning.source_packaging_order')}
                      </TextLink>
                    ) : (
                      (row.batch_code ?? t('ui.planning.source_packaging_order'))
                    ),
                },
                {
                  id: 'product',
                  header: t('ui.finished_stock.product'),
                  render: (row) => (
                    <TextLink href={planProductHash(row.product_id)}>
                      {t('ui.planning.open_product')}
                    </TextLink>
                  ),
                },
                {
                  id: 'quantity',
                  header: t('ui.finished_stock.quantity'),
                  numeric: true,
                  render: (row) => formatNumber(row.quantity),
                },
                {
                  id: 'planned',
                  header: t('ui.planning.planned_on'),
                  render: (row) => formatDay(row.planned_on, locale),
                },
                {
                  id: 'ready',
                  header: t('ui.planning.ready_on'),
                  render: (row) =>
                    row.ready_on ? formatDay(row.ready_on, locale) : t('ui.planning.no_day'),
                },
              ]}
            />
          </section>
        </>
      )}
    </TradePage>
  );
}
