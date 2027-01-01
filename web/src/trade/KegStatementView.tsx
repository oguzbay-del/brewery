import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { DataTable, StateView } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import { DownloadButton } from './files';
import { useLoad } from './hooks';
import { getKegStatement, getKegStatementFile } from './operationsApi';
import { DayField, Facts, LoadState } from './parts';
import { dayFromToday, money, seesPersonal, today, type TradeAccess } from './support';

/** The kegs and the deposits of one customer in a period, also as a file for the customer. */
export function KegStatementView({
  workspaceId,
  access,
  customerId,
}: {
  workspaceId: string;
  access: TradeAccess;
  customerId: string;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [from, setFrom] = useState(() => dayFromToday(-30));
  const [to, setTo] = useState(today);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        from && to
          ? getKegStatement(workspaceId, customerId, { from, to }, signal)
          : Promise.resolve(null),
      [workspaceId, customerId, from, to],
    ),
  );
  const statement = load.status === 'ready' ? load.data : null;
  const lang = locale.startsWith('tr') ? 'tr' : 'en';
  return (
    <>
      <div className="trade-filters">
        <DayField label={t('ui.complaint.from')} value={from} onChange={setFrom} />
        <DayField label={t('ui.complaint.until')} value={to} onChange={setTo} />
        {/* The files show the deposits, so only the sales roles get them. */}
        {statement &&
          seesPersonal(access) &&
          (['pdf', 'xlsx'] as const).map((format) => (
            <DownloadButton
              key={format}
              label={t(`ui.keg_tracking.download_${format}`)}
              name={`keg-statement-${to}.${format}`}
              load={() => getKegStatementFile(workspaceId, customerId, format, { from, to, lang })}
            />
          ))}
      </div>
      {load.status !== 'ready' ? (
        <LoadState load={load} />
      ) : (
        statement && (
          <>
            <Facts
              fields={[
                [t('ui.customer.customer'), statement.customer_name],
                [t('ui.keg_tracking.opening'), formatNumber(statement.opening_kegs)],
                [t('ui.keg_tracking.delivered'), formatNumber(statement.delivered)],
                [t('ui.keg_tracking.returned'), formatNumber(statement.returned)],
                [t('ui.keg_tracking.lost'), formatNumber(statement.lost)],
                [t('ui.keg_tracking.closing'), formatNumber(statement.closing_kegs)],
                ...(statement.deposits ?? []).map((row): [string, string] => [
                  t('ui.keg_tracking.deposit_in', { currency: row.currency }),
                  t('ui.keg_tracking.deposit_text', {
                    opening: money(row.opening, row.currency),
                    debit: money(row.debit, row.currency),
                    credit: money(row.credit, row.currency),
                    closing: money(row.closing, row.currency),
                  }),
                ]),
              ]}
            />
            <section className="trade-section">
              <Heading level={2}>{t('ui.keg_tracking.movements')}</Heading>
              <DataTable
                aria-label={t('ui.keg_tracking.movements')}
                rows={statement.movements.map((row, index) => ({ ...row, id: index }))}
                emptyState={<StateView kind="empty" title={t('ui.keg_tracking.empty_movements')} />}
                columns={[
                  {
                    id: 'at',
                    header: t('ui.keg_tracking.at'),
                    render: (row) => formatDateTime(row.at, locale),
                  },
                  {
                    id: 'kind',
                    header: t('ui.keg_tracking.movement'),
                    render: (row) => t(`ui.keg_tracking.movement_${row.kind}`),
                  },
                  {
                    id: 'serial',
                    header: t('ui.complaint.container_serial'),
                    isRowHeader: true,
                    render: (row) => row.serial_number,
                  },
                  {
                    id: 'lot',
                    header: t('ui.complaint.lot'),
                    render: (row) => row.lot_code ?? '—',
                  },
                  ...(statement.deposits
                    ? [
                        {
                          id: 'deposit',
                          header: t('ui.keg_tracking.deposit'),
                          numeric: true,
                          render: (row: (typeof statement.movements)[number]) =>
                            row.deposit_amount != null && row.deposit_currency
                              ? money(row.deposit_amount, row.deposit_currency)
                              : '—',
                        },
                      ]
                    : []),
                ]}
              />
            </section>
          </>
        )
      )}
    </>
  );
}
