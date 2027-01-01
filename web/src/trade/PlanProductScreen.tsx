import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber, withUnit } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Callout, DataTable, NumberField, StateView, StatusBadge } from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { PLANNING_HASH } from '../shell/screenLinks';
import { EarliestDelivery } from './EarliestDelivery';
import { useLoad, useSubmit } from './hooks';
import { getPlanProduct, setProductMinimum, type PlanProductDetail } from './operationsApi';
import { Facts, FormFrame, LoadState, TradePage } from './parts';
import { demandColumns } from './planColumns';
import { invalid, type TradeAccess } from './support';

const WEEKS = 12;

function MinimumForm({
  workspaceId,
  product,
  onSaved,
}: {
  workspaceId: string;
  product: PlanProductDetail;
  onSaved: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [minimum, setMinimum] = useState(product.min_quantity);
  const send = async () => {
    if (await submit.run(() => setProductMinimum(workspaceId, product.product_id, minimum))) {
      onSaved();
    }
  };
  return (
    <FormFrame title={t('ui.planning.minimum')} submit={submit} onSubmit={() => void send()}>
      <NumberField
        label={t('ui.planning.minimum_packages')}
        description={t('ui.planning.minimum_hint')}
        minValue={0}
        isRequired
        value={minimum}
        onChange={setMinimum}
        formatOptions={{ maximumFractionDigits: 0 }}
        {...invalid(submit.error, '/min_quantity', t)}
      />
    </FormFrame>
  );
}

/** E80: the supply and the demand of one product. */
export function PlanProductScreen({
  workspaceId,
  productId,
  access,
}: {
  workspaceId: string;
  productId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [saved, setSaved] = useState(false);
  const [quantity, setQuantity] = useState(Number.NaN);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getPlanProduct(workspaceId, productId, WEEKS, signal),
      [workspaceId, productId],
    ),
  );
  const back = <TextLink href={PLANNING_HASH}>{t('ui.planning.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.finished_stock.product')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const product = load.data;
  const { forecast } = product;
  const count = (id: string, header: string) => ({
    id,
    header,
    numeric: true,
    render: (row: Record<string, unknown>) => formatNumber(Number(row[id])),
  });
  return (
    <TradePage title={product.product_name} actions={back}>
      {saved && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      <Facts
        fields={[
          [t('ui.planning.sellable'), formatNumber(product.sellable_quantity)],
          [t('ui.planning.undated'), formatNumber(product.undated_quantity)],
          [
            t('ui.planning.unassigned'),
            product.unassigned_volume_l > 0
              ? withUnit(formatNumber(product.unassigned_volume_l), 'L')
              : null,
          ],
          [
            t('ui.planning.forecast'),
            forecast.weekly_quantity == null
              ? t('ui.planning.forecast_missing')
              : t('ui.planning.forecast_text', {
                  count: formatNumber(forecast.weekly_quantity, { maximumFractionDigits: 1 }),
                  weeks: forecast.weeks,
                }),
          ],
        ]}
      />
      <div className="trade-filters">
        <NumberField
          label={t('ui.planning.question_quantity')}
          minValue={1}
          value={quantity}
          onChange={setQuantity}
          formatOptions={{ maximumFractionDigits: 0 }}
        />
        <EarliestDelivery workspaceId={workspaceId} productId={productId} quantity={quantity} />
      </div>
      <section className="trade-section">
        <Heading level={2}>{t('ui.planning.weeks')}</Heading>
        <DataTable
          aria-label={t('ui.planning.weeks')}
          density="compact"
          rows={product.weeks.map((week) => ({ ...week, id: week.week_start }))}
          columns={[
            {
              id: 'week',
              header: t('ui.planning.week'),
              isRowHeader: true,
              render: (row) => formatDay(row.week_start, locale),
            },
            count('supply_quantity', t('ui.planning.supply')),
            count('order_quantity', t('ui.sales_order.title')),
            count('standing_quantity', t('ui.planning.standing_orders')),
            count('free_quantity', t('ui.planning.free')),
            count('promisable_quantity', t('ui.planning.promisable')),
            count('missing_quantity', t('ui.planning.missing')),
          ]}
        />
      </section>
      <section className="trade-section">
        <Heading level={2}>{t('ui.planning.supply')}</Heading>
        <DataTable
          aria-label={t('ui.planning.supply')}
          rows={product.supply.map((row, index) => ({ ...row, id: index }))}
          emptyState={<StateView kind="empty" title={t('ui.planning.empty_supply')} />}
          columns={[
            {
              id: 'source',
              header: t('ui.planning.source'),
              isRowHeader: true,
              render: (row) => (
                <>
                  {[t(`ui.planning.source_${row.source}`), row.batch_code]
                    .filter((text) => text)
                    .join(' · ')}{' '}
                  {row.late && <StatusBadge tone="warning" label={t('ui.planning.late_supply')} />}
                </>
              ),
            },
            {
              id: 'planned',
              header: t('ui.planning.planned_on'),
              render: (row) => (row.planned_on ? formatDay(row.planned_on, locale) : '—'),
            },
            {
              id: 'ready',
              header: t('ui.planning.ready_on'),
              render: (row) =>
                row.ready_on ? formatDay(row.ready_on, locale) : t('ui.planning.no_day'),
            },
            count('quantity', t('ui.finished_stock.quantity')),
          ]}
        />
      </section>
      <section className="trade-section">
        <Heading level={2}>{t('ui.planning.demand')}</Heading>
        <DataTable
          aria-label={t('ui.planning.demand')}
          rows={product.demand.map((row, index) => ({ ...row, id: index }))}
          emptyState={<StateView kind="empty" title={t('ui.planning.empty_demand')} />}
          columns={demandColumns(t, locale, false)}
        />
      </section>
      {access.canWrite && access.can('planning.manage') && (
        <MinimumForm
          key={product.min_quantity}
          workspaceId={workspaceId}
          product={product}
          onSaved={() => {
            setSaved(true);
            load.reload();
          }}
        />
      )}
    </TradePage>
  );
}
