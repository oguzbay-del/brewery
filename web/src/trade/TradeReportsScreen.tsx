import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber, withUnit } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { DataTable, NumberField, SelectField, StateView, Tabs, type DataTableColumn } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { customerHash } from '../shell/screenLinks';
import { useLoad } from './hooks';
import {
  getDeliveryReport,
  getSalesReport,
  listDormantCustomers,
  type Period,
  type SalesReport,
} from './operationsApi';
import { DayField, Facts, LoadState, TradePage } from './parts';
import { usePeople } from './people';
import { dayFromToday, money, ownOnly, seesPersonal, today, type TradeAccess } from './support';

interface Props {
  workspaceId: string;
  access: TradeAccess;
}

const GROUPS = ['customer', 'product', 'sales_rep'] as const;

function Sales({ workspaceId, access, from, to }: Props & Period) {
  const t = useTranslate();
  const [group, setGroup] = useState<string>('customer');
  const report = useLoad(
    useCallback(
      (signal: AbortSignal) => getSalesReport(workspaceId, { from, to, group_by: group }, signal),
      [workspaceId, from, to, group],
    ),
  );
  const columns: DataTableColumn<SalesReport['rows'][number] & { id: string }>[] = [
    {
      id: 'name',
      header: t(`ui.trade_report.group_${group}`),
      isRowHeader: true,
      render: (row) => row.name ?? t('ui.customer.nobody'),
    },
    {
      id: 'packages',
      header: t('ui.shipment.packages'),
      numeric: true,
      render: (row) => formatNumber(row.packages),
    },
    {
      id: 'volume',
      header: t('ui.planning.volume'),
      numeric: true,
      render: (row) => withUnit(formatNumber(row.volume_l, { maximumFractionDigits: 1 }), 'L'),
    },
  ];
  if (seesPersonal(access) || access.can('accounting.export')) {
    columns.push({
      id: 'net',
      header: t('ui.trade_report.net_amount'),
      numeric: true,
      render: (row) =>
        row.net_amount != null && row.currency ? money(row.net_amount, row.currency) : '—',
    });
  }
  return (
    <section className="trade-section">
      <div className="trade-filters">
        <SelectField
          label={t('ui.complaint.group_by')}
          value={group}
          onChange={setGroup}
          options={GROUPS.map((value) => ({ value, label: t(`ui.trade_report.group_${value}`) }))}
        />
      </div>
      {report.status !== 'ready' ? (
        <LoadState load={report} />
      ) : (
        <DataTable
          aria-label={t('ui.trade_report.sales')}
          // One name has a row for each currency.
          rows={report.data.rows.map((row, index) => ({ ...row, id: `${row.id ?? ''}:${index}` }))}
          emptyState={<StateView kind="empty" title={t('ui.trade_report.empty_sales')} />}
          columns={columns}
        />
      )}
    </section>
  );
}

function Deliveries({ workspaceId, from, to }: { workspaceId: string } & Period) {
  const t = useTranslate();
  const report = useLoad(
    useCallback(
      (signal: AbortSignal) => getDeliveryReport(workspaceId, { from, to }, signal),
      [workspaceId, from, to],
    ),
  );
  if (report.status !== 'ready') return <LoadState load={report} />;
  const { data } = report;
  const share = (count: number, percent: number | null | undefined) =>
    percent == null ? formatNumber(count) : `${formatNumber(count)} (${formatNumber(percent)}%)`;
  return (
    <section className="trade-section">
      <p className="trade-muted">{t('ui.trade_report.deliveries_hint')}</p>
      <Facts
        fields={[
          [t('ui.trade_report.orders'), formatNumber(data.orders)],
          [t('ui.trade_report.ordered'), formatNumber(data.ordered_packages)],
          [t('ui.trade_report.delivered'), share(data.delivered_packages, data.fulfilment_pct)],
          [
            t('ui.trade_report.on_time_in_full'),
            share(data.on_time_in_full, data.on_time_in_full_pct),
          ],
        ]}
      />
      <DataTable
        aria-label={t('ui.trade_report.reasons')}
        rows={data.reasons.map((row) => ({ ...row, id: row.reason_code }))}
        emptyState={<StateView kind="empty" title={t('ui.trade_report.empty_reasons')} />}
        columns={[
          {
            id: 'reason',
            header: t('ui.shipment.reason'),
            isRowHeader: true,
            render: (row) => t(`ui.shipment.reason_${row.reason_code}`),
          },
          {
            id: 'count',
            header: t('ui.trade_report.deliveries'),
            numeric: true,
            render: (row) => formatNumber(row.deliveries),
          },
        ]}
      />
    </section>
  );
}

function Dormant({ workspaceId, access }: Props) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [days, setDays] = useState(60);
  const limit = Number.isNaN(days) ? 60 : days;
  const rows = useLoad(
    useCallback(
      (signal: AbortSignal) => listDormantCustomers(workspaceId, limit, signal),
      [workspaceId, limit],
    ),
  );
  return (
    <section className="trade-section">
      <div className="trade-filters">
        <NumberField
          label={t('ui.trade_report.days_without_order')}
          minValue={1}
          maxValue={3650}
          value={days}
          onChange={setDays}
          formatOptions={{ maximumFractionDigits: 0 }}
        />
      </div>
      {rows.status !== 'ready' ? (
        <LoadState load={rows} />
      ) : (
        <DataTable
          aria-label={t('ui.trade_report.dormant')}
          rows={rows.data.map((row) => ({ ...row, id: row.customer_id }))}
          emptyState={<StateView kind="empty" title={t('ui.trade_report.empty_dormant')} />}
          columns={[
            {
              id: 'customer',
              header: t('ui.customer.customer'),
              isRowHeader: true,
              render: (row) => (
                <TextLink href={customerHash(row.customer_id)}>{row.customer_name}</TextLink>
              ),
            },
            {
              id: 'last',
              header: t('ui.trade_report.last_order'),
              render: (row) =>
                row.last_order_on
                  ? formatDay(row.last_order_on, locale)
                  : t('ui.trade_report.never'),
            },
            {
              id: 'days',
              header: t('ui.keg_tracking.days'),
              numeric: true,
              render: (row) => (row.days == null ? '—' : formatNumber(row.days)),
            },
            {
              id: 'rep',
              header: t('ui.customer.sales_rep'),
              render: (row) => people.name(row.sales_rep_id),
            },
          ]}
        />
      )}
    </section>
  );
}

/** The sales and delivery reports (#2272). A sale is a package that arrived. */
export function TradeReportsScreen({ workspaceId, access }: Props) {
  const t = useTranslate();
  const [from, setFrom] = useState(() => dayFromToday(-30));
  const [to, setTo] = useState(today);
  const common = { workspaceId, access };
  const ready = from !== '' && to !== '';
  const noPeriod = <StateView kind="empty" title={t('ui.trade_report.choose_period')} />;
  return (
    <TradePage
      title={t('ui.trade_report.title')}
      description={ownOnly(access) ? t('ui.trade_report.own_only') : undefined}
    >
      <div className="trade-filters">
        <DayField label={t('ui.complaint.from')} value={from} onChange={setFrom} />
        <DayField label={t('ui.complaint.until')} value={to} onChange={setTo} />
      </div>
      <Tabs
        label={t('ui.trade_report.title')}
        tabs={[
          {
            id: 'sales',
            label: t('ui.trade_report.sales'),
            content: ready ? <Sales {...common} from={from} to={to} /> : noPeriod,
          },
          {
            id: 'deliveries',
            label: t('ui.trade_report.deliveries'),
            content: ready ? (
              <Deliveries workspaceId={workspaceId} from={from} to={to} />
            ) : (
              noPeriod
            ),
          },
          {
            id: 'dormant',
            label: t('ui.trade_report.dormant'),
            content: <Dormant {...common} />,
          },
        ]}
      />
    </TradePage>
  );
}
