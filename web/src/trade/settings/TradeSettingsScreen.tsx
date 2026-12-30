import { useState } from 'react';
import { SegmentedControl } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import { FinishedProductsScreen } from './FinishedProductsScreen';
import { PurchaseItemsScreen } from './PurchaseItemsScreen';
import { TradeDenied } from './TradeRecords';
import { WarehousesScreen } from './WarehousesScreen';
import { useTradeSettingsText } from './texts';
import './tradeSettings.css';

/** One list of the trade settings. */
export type TradeSettingsList = 'purchaseItems' | 'warehouses' | 'finishedProducts';

export interface TradeSettingsScreenProps {
  workspaceId: string;
  /** `purchasing.view`. It opens the purchase item and warehouse lists. */
  canViewPurchase: boolean;
  /** `sales.view`. It opens the finished product list. */
  canViewSales: boolean;
}

/** The trade settings: the lists that the member may read, with one list active at a time. */
export function TradeSettingsScreen({
  workspaceId,
  canViewPurchase,
  canViewSales,
}: TradeSettingsScreenProps) {
  const texts = useTradeSettingsText();
  const [choice, setChoice] = useState<TradeSettingsList>('purchaseItems');

  const visible: TradeSettingsList[] = [
    ...(canViewPurchase ? (['purchaseItems', 'warehouses'] as const) : []),
    ...(canViewSales ? (['finishedProducts'] as const) : []),
  ];
  const active = visible.includes(choice) ? choice : visible[0];

  return (
    <div className="trade-settings-page">
      <PageHeader title={texts.title} description={texts.intro} />
      {active === undefined && <TradeDenied label={texts.title} texts={texts.state} />}
      {visible.length > 1 && active !== undefined && (
        <SegmentedControl
          label={texts.title}
          options={visible.map((id) => ({ value: id, label: texts.tabs[id] }))}
          value={active}
          onChange={(value) => setChoice(value as TradeSettingsList)}
        />
      )}
      {active === 'purchaseItems' && <PurchaseItemsScreen workspaceId={workspaceId} canView />}
      {active === 'warehouses' && <WarehousesScreen workspaceId={workspaceId} canView />}
      {active === 'finishedProducts' && (
        <FinishedProductsScreen workspaceId={workspaceId} canView />
      )}
    </div>
  );
}
