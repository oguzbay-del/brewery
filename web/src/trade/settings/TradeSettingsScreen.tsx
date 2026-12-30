import { useState } from 'react';
import { Button } from '../../kit';
import { FinishedProductsScreen } from './FinishedProductsScreen';
import { PurchaseItemsScreen } from './PurchaseItemsScreen';
import { WarehousesScreen } from './WarehousesScreen';
import { useTradeSettingsText } from './texts';
import './tradeSettings.css';

/** One list of the trade settings. */
export type TradeSettingsList = 'purchaseItems' | 'warehouses' | 'finishedProducts';

export interface TradeSettingsScreenProps {
  workspaceId: string;
  /** `purchasing.view`. */
  canViewPurchase: boolean;
  /** `cost.view`, which the purchase cost column needs. */
  canSeeCost: boolean;
  /** `sales.view`. */
  canViewSales: boolean;
}

/** The three lists of the trade settings, with one list active at a time. */
export function TradeSettingsScreen({
  workspaceId,
  canViewPurchase,
  canSeeCost,
  canViewSales,
}: TradeSettingsScreenProps) {
  const texts = useTradeSettingsText();
  const [active, setActive] = useState<TradeSettingsList>('purchaseItems');

  const lists: { id: TradeSettingsList; label: string }[] = [
    { id: 'purchaseItems', label: texts.tabs.purchaseItems },
    { id: 'warehouses', label: texts.tabs.warehouses },
    { id: 'finishedProducts', label: texts.tabs.finishedProducts },
  ];

  return (
    <div className="trade-settings-page">
      <p className="trade-settings__intro">{texts.intro}</p>
      <div className="trade-settings__tabs" role="group" aria-label={texts.title}>
        {lists.map((list) => (
          <Button key={list.id} onClick={() => setActive(list.id)}>
            {list.label}
          </Button>
        ))}
      </div>
      {active === 'purchaseItems' && (
        <PurchaseItemsScreen
          workspaceId={workspaceId}
          canView={canViewPurchase}
          canSeeCost={canSeeCost}
        />
      )}
      {active === 'warehouses' && (
        <WarehousesScreen workspaceId={workspaceId} canView={canViewPurchase} />
      )}
      {active === 'finishedProducts' && (
        <FinishedProductsScreen workspaceId={workspaceId} canView={canViewSales} />
      )}
    </div>
  );
}
