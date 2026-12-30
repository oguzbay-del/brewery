import { useCallback, useState } from 'react';
import { SearchField } from '../../kit';
import { TradeDenied, TradeRecords, TradeRecordList } from './TradeRecords';
import { formatDecimal } from './format';
import { listPurchaseItems } from './tradeSettingsApi';
import { useTradeCollection } from './useTradeCollection';
import { useTradeSettingsLocale, useTradeSettingsText } from './texts';

export interface PurchaseItemsScreenProps {
  workspaceId: string;
  /** `purchasing.view`. Without it the screen shows the permission state. */
  canView: boolean;
}

/** The purchase item list of the trade settings. */
export function PurchaseItemsScreen({ workspaceId, canView }: PurchaseItemsScreenProps) {
  const texts = useTradeSettingsText();
  const locale = useTradeSettingsLocale();
  const [query, setQuery] = useState('');
  const load = useCallback((id: string, signal: AbortSignal) => listPurchaseItems(id, signal), []);
  const { state, reload } = useTradeCollection(workspaceId, load, canView);

  const records = state.status === 'ready' ? state.items : [];
  const needle = query.trim().toLocaleLowerCase();
  const rows = records.filter(
    (item) =>
      needle.length === 0 ||
      item.name.toLocaleLowerCase().includes(needle) ||
      item.code.toLocaleLowerCase().includes(needle),
  );

  if (!canView) return <TradeDenied label={texts.tabs.purchaseItems} texts={texts.state} />;

  const recordRows = rows.map((item) => ({
    id: item.id,
    fields: [
      { key: 'code', label: texts.purchaseItems.code, value: item.code },
      { key: 'name', label: texts.purchaseItems.name, value: item.name },
      { key: 'unit', label: texts.purchaseItems.unit, value: item.unit },
      {
        key: 'minStock',
        label: texts.purchaseItems.minStock,
        value: formatDecimal(locale, String(item.min_stock), texts.state.noValue),
      },
      {
        key: 'status',
        label: texts.purchaseItems.status,
        value: item.is_active ? texts.purchaseItems.active : texts.purchaseItems.inactive,
      },
    ],
  }));

  return (
    <div className="trade-settings">
      <SearchField
        value={query}
        onChange={setQuery}
        label={texts.tabs.purchaseItems}
        placeholder={texts.search.purchaseItems}
        clearLabel={texts.clearSearch}
      />
      <TradeRecords
        label={texts.tabs.purchaseItems}
        state={state}
        onRetry={reload}
        texts={texts.state}
        hasRecords={recordRows.length > 0}
      >
        <TradeRecordList records={recordRows} />
      </TradeRecords>
    </div>
  );
}
