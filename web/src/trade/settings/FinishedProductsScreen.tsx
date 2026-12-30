import { useCallback, useState } from 'react';
import { SearchField } from '../../kit';
import { TradeDenied, TradeRecords, TradeRecordList } from './TradeRecords';
import { listFinishedProducts } from './tradeSettingsApi';
import { useTradeCollection } from './useTradeCollection';
import { useTradeSettingsText } from './texts';

export interface FinishedProductsScreenProps {
  workspaceId: string;
  /** `sales.view`. Without it the screen shows the permission state. */
  canView: boolean;
}

/** The finished product list of the trade settings. */
export function FinishedProductsScreen({ workspaceId, canView }: FinishedProductsScreenProps) {
  const texts = useTradeSettingsText();
  const [query, setQuery] = useState('');
  const load = useCallback(
    (id: string, signal: AbortSignal) => listFinishedProducts(id, signal),
    [],
  );
  const { state, reload } = useTradeCollection(workspaceId, load, canView);

  const records = state.status === 'ready' ? state.items : [];
  const needle = query.trim().toLocaleLowerCase();
  const rows = records.filter(
    (item) =>
      needle.length === 0 ||
      item.name.toLocaleLowerCase().includes(needle) ||
      item.sku.toLocaleLowerCase().includes(needle),
  );

  if (!canView) return <TradeDenied label={texts.tabs.finishedProducts} texts={texts.state} />;

  const recordRows = rows.map((item) => ({
    id: item.id,
    fields: [
      { key: 'sku', label: texts.finishedProducts.sku, value: item.sku },
      { key: 'name', label: texts.finishedProducts.name, value: item.name },
      { key: 'unit', label: texts.finishedProducts.unit, value: item.unit },
      {
        key: 'package',
        label: texts.finishedProducts.packageType,
        value: item.package_type ?? texts.state.noValue,
      },
      {
        key: 'status',
        label: texts.finishedProducts.status,
        value: item.is_active ? texts.finishedProducts.active : texts.finishedProducts.inactive,
      },
    ],
  }));

  return (
    <div className="trade-settings">
      <SearchField
        value={query}
        onChange={setQuery}
        label={texts.tabs.finishedProducts}
        placeholder={texts.search.finishedProducts}
        clearLabel={texts.clearSearch}
      />
      <TradeRecords
        label={texts.tabs.finishedProducts}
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
