import { useWorkspace } from '../../workspace/useWorkspace';
import { TradeDenied } from './TradeRecords';
import { TradeSettingsScreen } from './TradeSettingsScreen';
import { useTradeSettingsText } from './texts';

export interface TradeSettingsRouteProps {
  /** `purchasing.view`. The route layer reads it from the member permissions. */
  canViewPurchase?: boolean;
  /** `cost.view`. */
  canSeeCost?: boolean;
  /** `sales.view`. */
  canViewSales?: boolean;
}

/**
 * The trade settings in Business mode. It reads the workspace first, so it sends no request
 * before the workspace is ready.
 */
export function TradeSettingsRoute({
  canViewPurchase = false,
  canSeeCost = false,
  canViewSales = false,
}: TradeSettingsRouteProps) {
  const workspace = useWorkspace();
  const texts = useTradeSettingsText();

  if (workspace.status === 'loading') {
    return (
      <div className="trade-settings__state" role="region" aria-label={texts.title}>
        <p className="trade-settings__state-body" role="status">
          {texts.state.loading}
        </p>
      </div>
    );
  }

  if (workspace.status !== 'ready') {
    return <TradeDenied label={texts.title} texts={texts.state} />;
  }

  return (
    <TradeSettingsScreen
      workspaceId={workspace.workspaceId}
      canViewPurchase={canViewPurchase}
      canSeeCost={canSeeCost}
      canViewSales={canViewSales}
    />
  );
}

export default TradeSettingsRoute;
