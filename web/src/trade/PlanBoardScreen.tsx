import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Callout, DataTable, SearchField, SelectField, StateView, StatusBadge } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { AFFECTED_ORDERS_HASH, planProductHash, STANDING_ORDERS_HASH } from '../shell/screenLinks';
import { BrewSuggestions } from './BrewSuggestions';
import { usePages } from './hooks';
import { listPlanBoard, type PlanProduct } from './operationsApi';
import { LoadState, MoreButton, TradePage } from './parts';
import type { TradeAccess } from './support';

const WEEKS = ['4', '8', '12', '26'] as const;

/** E79: the weekly plan of the products. The server makes the plan at each read. */
export function PlanBoardScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [weeks, setWeeks] = useState<string>('8');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const board = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listPlanBoard(workspaceId, { weeks: Number(weeks), q, cursor }, signal),
      [workspaceId, weeks, q],
    ),
  );
  const products = board.status === 'ready' ? board.data : [];
  return (
    <TradePage
      title={t('ui.planning.title')}
      description={t('ui.planning.body')}
      actions={
        <>
          <TextLink href={AFFECTED_ORDERS_HASH}>{t('ui.planning.affected')}</TextLink>
          <TextLink href={STANDING_ORDERS_HASH}>{t('ui.planning.standing_orders')}</TextLink>
        </>
      }
    >
      <div className="trade-filters">
        <SearchField
          label={t('ui.planning.search')}
          clearLabel={t('ui.purchasing.clear')}
          value={text}
          onChange={setText}
          onSubmit={(value) => setQ(value.trim())}
          onClear={() => setQ('')}
        />
        <SelectField
          label={t('ui.planning.weeks')}
          value={weeks}
          onChange={setWeeks}
          options={WEEKS.map((value) => ({ value, label: value }))}
        />
      </div>
      {board.status !== 'ready' ? (
        <LoadState load={board} />
      ) : (
        <>
          <Callout tone="info" title={t('ui.planning.cell_hint')} />
          <DataTable
            aria-label={t('ui.planning.title')}
            density="compact"
            rows={products.map((row) => ({ ...row, id: row.product_id }))}
            emptyState={<StateView kind="empty" title={t('ui.planning.empty')} />}
            columns={[
              {
                id: 'product',
                header: t('ui.finished_stock.product'),
                isRowHeader: true,
                render: (row) => (
                  <TextLink href={planProductHash(row.product_id)}>
                    {`${row.product_code} · ${row.product_name}`}
                  </TextLink>
                ),
              },
              {
                id: 'sellable',
                header: t('ui.planning.sellable'),
                numeric: true,
                render: (row) => formatNumber(row.sellable_quantity),
              },
              {
                id: 'undated',
                header: t('ui.planning.undated'),
                numeric: true,
                render: (row) => formatNumber(row.undated_quantity),
              },
              ...(products[0]?.weeks ?? []).map((week, index) => ({
                id: week.week_start,
                header: formatDay(week.week_start, locale),
                numeric: true,
                render: (row: PlanProduct) => {
                  const cell = row.weeks[index];
                  if (!cell) return '—';
                  if (cell.missing_quantity > 0) {
                    return (
                      <StatusBadge
                        tone="error"
                        label={t('ui.planning.missing_count', { count: cell.missing_quantity })}
                      />
                    );
                  }
                  return cell.below_minimum ? (
                    <StatusBadge
                      tone="warning"
                      label={t('ui.planning.below_minimum', { count: cell.free_quantity })}
                    />
                  ) : (
                    formatNumber(cell.free_quantity)
                  );
                },
              })),
            ]}
          />
        </>
      )}
      <MoreButton pages={board} />
      <BrewSuggestions
        workspaceId={workspaceId}
        access={access}
        weeks={Number(weeks)}
        onAccepted={board.reload}
      />
    </TradePage>
  );
}
