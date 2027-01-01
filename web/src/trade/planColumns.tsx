import { formatDay } from '../i18n/dates';
import { formatNumber } from '../i18n/numbers';
import type { DataTableColumn } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { salesOrderHash } from '../shell/screenLinks';
import type { DemandItem } from './operationsApi';
import type { Translate } from './support';

/** The needs of the plan: open orders, standing orders and minimum stock. */
export function demandColumns(
  t: Translate,
  locale: string,
  withProduct: boolean,
): DataTableColumn<DemandItem & { id: number }>[] {
  const nameOf = (row: DemandItem) => {
    const kind = t(`ui.planning.demand_${row.kind}`);
    const name = row.order_number ?? row.standing_order_name;
    return name ? `${kind} · ${name}` : kind;
  };
  return [
    {
      id: 'need',
      header: t('ui.planning.need'),
      isRowHeader: true,
      render: (row) =>
        row.order_id ? (
          <TextLink href={salesOrderHash(row.order_id)}>{nameOf(row)}</TextLink>
        ) : (
          nameOf(row)
        ),
    },
    ...(withProduct
      ? [
          {
            id: 'product',
            header: t('ui.finished_stock.product'),
            render: (row: DemandItem) => row.product_name,
          },
        ]
      : []),
    {
      id: 'customer',
      header: t('ui.customer.customer'),
      render: (row) => row.customer_name ?? '—',
    },
    {
      id: 'day',
      header: t('ui.planning.needed_on'),
      render: (row) => formatDay(row.needed_on, locale),
    },
    {
      id: 'quantity',
      header: t('ui.finished_stock.quantity'),
      numeric: true,
      render: (row) => formatNumber(row.quantity),
    },
    {
      id: 'short',
      header: t('ui.planning.short'),
      numeric: true,
      render: (row) => formatNumber(row.short_quantity),
    },
  ];
}
