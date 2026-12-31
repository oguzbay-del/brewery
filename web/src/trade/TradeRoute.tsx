import { useTranslate } from '../i18n/useText';
import { StateView } from '../kit';
import { navGateAllows, TRADE_GATES, type TradeScreenKey } from '../shell/navigation';
import { purchaseOrderHash, purchaseOrdersHash, supplierHash } from '../shell/screenLinks';
import type { WorkspaceMode } from '../workspace/useWorkspace';
import { ApprovalSettingsScreen } from './ApprovalSettingsScreen';
import { ItemsScreen } from './ItemsScreen';
import { OrderDetailScreen } from './OrderDetailScreen';
import { OrderForm } from './OrderForm';
import { OrdersScreen } from './OrdersScreen';
import { TradePage } from './parts';
import { ProductsScreen } from './ProductsScreen';
import { ReceivingScreen } from './ReceivingScreen';
import { SupplierDetailScreen } from './SupplierDetailScreen';
import { SuppliersScreen } from './SuppliersScreen';
import type { TradeAccess } from './support';
import { WarehousesScreen } from './WarehousesScreen';

export interface TradeRouteProps {
  screen: TradeScreenKey;
  params: Record<string, string | undefined>;
  workspaceId: string;
  mode?: WorkspaceMode;
  /** Missing when the session did not give the permissions. */
  permissions?: readonly string[];
  userId?: string | null;
  /** False while the module is read-only. */
  canWrite: boolean;
  go: (hash: string) => void;
}

/** The purchasing screens (E73, E75, E76) and their settings. Business mode only. */
export function TradeRoute({
  screen,
  params,
  workspaceId,
  mode,
  permissions,
  userId,
  canWrite,
  go,
}: TradeRouteProps) {
  const t = useTranslate();
  if (mode === 'home') {
    return <StateView kind="empty" title={t('ui.purchasing.business_only')} />;
  }
  const profile = { mode: mode ?? null, permissions: permissions ?? null };
  const access: TradeAccess = {
    can: (permission) => permissions === undefined || permissions.includes(permission),
    canWrite,
    userId: userId ?? null,
  };
  // The form of a new order is for the buyer; the other gates are the gates of the navigation.
  const allowed =
    navGateAllows(TRADE_GATES[screen], profile) &&
    (screen !== 'E75N' || (canWrite && access.can('purchasing.manage')));
  if (!allowed) {
    return (
      <StateView
        kind="error"
        title={t('ui.purchasing.section')}
        description={t('ui.purchasing.error_permission')}
      />
    );
  }

  const common = { workspaceId, access };
  switch (screen) {
    case 'E73':
      return <SuppliersScreen {...common} onOpen={(id) => go(supplierHash(id))} />;
    case 'E73D':
      return params.supplierId ? (
        <SupplierDetailScreen key={params.supplierId} {...common} supplierId={params.supplierId} />
      ) : null;
    case 'E75':
      return (
        <OrdersScreen
          key={`${params.supplier ?? ''}:${params.status ?? ''}`}
          {...common}
          supplierId={params.supplier}
          initialStatus={params.status}
        />
      );
    case 'E75N':
      return (
        <TradePage title={t('ui.purchasing.new_order')}>
          <OrderForm
            workspaceId={workspaceId}
            order={null}
            supplierId={params.supplier}
            onSaved={(order) => go(purchaseOrderHash(order.id))}
            onCancel={() => go(purchaseOrdersHash())}
            onStale={() => go(purchaseOrdersHash())}
          />
        </TradePage>
      );
    case 'E75D':
      return params.orderId ? (
        <OrderDetailScreen key={params.orderId} {...common} orderId={params.orderId} />
      ) : null;
    case 'E76':
      return <ReceivingScreen key={params.order ?? ''} {...common} orderId={params.order} />;
    case 'E08I':
      return <ItemsScreen {...common} />;
    case 'E08W':
      return <WarehousesScreen {...common} />;
    case 'E08F':
      return <ProductsScreen {...common} />;
    case 'E08L':
      return <ApprovalSettingsScreen {...common} />;
  }
}
