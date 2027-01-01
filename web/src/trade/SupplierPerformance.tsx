import { useCallback } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Heading } from '../kit/Elements/Elements';
import { getSupplierPerformance } from './api';
import { useLoad } from './hooks';
import { Facts, LoadState } from './parts';

/** E73: how the supplier delivered its finished orders. The server calculates the values. */
export function SupplierPerformance({
  workspaceId,
  supplierId,
  showsPrices,
}: {
  workspaceId: string;
  supplierId: string;
  /** False without `cost.view`: the server then sends no price difference. */
  showsPrices: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getSupplierPerformance(workspaceId, supplierId, signal),
      [workspaceId, supplierId],
    ),
  );
  const none = t('ui.purchasing.performance_unknown');
  const percent = (value: number, signed = false) =>
    formatNumber(value / 100, {
      style: 'percent',
      maximumFractionDigits: 1,
      signDisplay: signed ? 'exceptZero' : 'auto',
    });
  const share = (count: number, total: number, value: number | null | undefined) =>
    value == null
      ? none
      : t('ui.purchasing.performance_share', {
          percent: percent(value),
          count: formatNumber(count),
          total: formatNumber(total),
        });
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.purchasing.performance')}</Heading>
      {load.status !== 'ready' ? (
        <LoadState load={load} />
      ) : load.data.finished_orders === 0 ? (
        <p className="trade-muted">{t('ui.purchasing.performance_empty')}</p>
      ) : (
        <>
          <p className="trade-muted">
            {t('ui.purchasing.performance_period', {
              date: formatDay(load.data.from_date, locale),
            })}
          </p>
          <Facts
            fields={[
              [
                t('ui.purchasing.performance_on_time'),
                share(load.data.on_time_orders, load.data.dated_orders, load.data.on_time_pct),
              ],
              [
                t('ui.purchasing.performance_complete'),
                share(load.data.complete_orders, load.data.finished_orders, load.data.complete_pct),
              ],
              [
                t('ui.purchasing.performance_price'),
                showsPrices &&
                  (load.data.price_variance_pct == null
                    ? none
                    : percent(load.data.price_variance_pct, true)),
              ],
            ]}
          />
        </>
      )}
    </section>
  );
}
