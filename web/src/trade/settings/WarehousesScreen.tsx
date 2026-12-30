import { useCallback, useState } from 'react';
import { SearchField } from '../../kit';
import { TradeDenied, TradeRecords, TradeRecordList } from './TradeRecords';
import { listWarehouses } from './tradeSettingsApi';
import { useTradeCollection } from './useTradeCollection';
import { useTradeSettingsText } from './texts';

export interface WarehousesScreenProps {
  workspaceId: string;
  /** Permission to read the warehouses of the workspace. */
  canView: boolean;
}

/** The warehouse list of the trade settings. */
export function WarehousesScreen({ workspaceId, canView }: WarehousesScreenProps) {
  const texts = useTradeSettingsText();
  const [query, setQuery] = useState('');
  const load = useCallback((id: string, signal: AbortSignal) => listWarehouses(id, signal), []);
  const { state, reload } = useTradeCollection(workspaceId, load, canView);

  const records = state.status === 'ready' ? state.items : [];
  const needle = query.trim().toLocaleLowerCase();
  const rows = records.filter(
    (item) =>
      needle.length === 0 ||
      item.name.toLocaleLowerCase().includes(needle) ||
      item.code.toLocaleLowerCase().includes(needle),
  );

  if (!canView) return <TradeDenied label={texts.tabs.warehouses} texts={texts.state} />;

  const recordRows = rows.map((item) => ({
    id: item.id,
    fields: [
      { key: 'code', label: texts.warehouses.code, value: item.code },
      { key: 'name', label: texts.warehouses.name, value: item.name },
      {
        key: 'kind',
        label: texts.warehouses.kind,
        value: texts.warehouses.kinds[item.kind] ?? item.kind,
      },
      {
        key: 'default',
        label: texts.warehouses.defaultWarehouse,
        value: item.is_default ? texts.state.yes : texts.state.no,
      },
      {
        key: 'status',
        label: texts.warehouses.status,
        value: item.is_active ? texts.warehouses.active : texts.warehouses.inactive,
      },
    ],
  }));

  return (
    <div className="trade-settings">
      <SearchField
        value={query}
        onChange={setQuery}
        label={texts.tabs.warehouses}
        placeholder={texts.search.warehouses}
        clearLabel={texts.clearSearch}
      />
      <TradeRecords
        label={texts.tabs.warehouses}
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
