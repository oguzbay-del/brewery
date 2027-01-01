import { useTranslate } from '../i18n/useText';
import { StateView } from '../kit';
import { navGateAllows, TRADE_GATES, type TradeScreenKey } from '../shell/navigation';
import {
  complaintHash,
  customerHash,
  packagingOrderHash,
  purchaseOrderHash,
  purchaseOrdersHash,
  returnHash,
  salesOrderHash,
  salesOrdersHash,
  supplierHash,
} from '../shell/screenLinks';
import type { WorkspaceMode } from '../workspace/useWorkspace';
import { ApprovalSettingsScreen } from './ApprovalSettingsScreen';
import { ComplaintReportScreen } from './ComplaintReportScreen';
import { ComplaintScreen } from './ComplaintScreen';
import { ComplaintsScreen } from './ComplaintsScreen';
import { CustomerDetailScreen } from './CustomerDetailScreen';
import { CustomersScreen } from './CustomersScreen';
import { FinishedLotScreen } from './FinishedLotScreen';
import { FinishedStockScreen } from './FinishedStockScreen';
import { ItemsScreen } from './ItemsScreen';
import { OrderDetailScreen } from './OrderDetailScreen';
import { OrderForm } from './OrderForm';
import { OrdersScreen } from './OrdersScreen';
import { PackagingOrderScreen } from './PackagingOrderScreen';
import { PackagingOrdersScreen } from './PackagingOrdersScreen';
import { TradePage } from './parts';
import { ProductsScreen } from './ProductsScreen';
import { ReceivingScreen } from './ReceivingScreen';
import { ReturnScreen } from './ReturnScreen';
import { ReturnsScreen } from './ReturnsScreen';
import { SalesOrderForm } from './SalesOrderForm';
import { SalesOrderScreen } from './SalesOrderScreen';
import { SalesOrdersScreen } from './SalesOrdersScreen';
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

/** The sales, stock, packaging and purchasing screens (E65, E67, E68, E73, E75-E78, E85, E87) and their settings. Business mode only. */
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
  const purchasing = /^E(73|75|76|08)/.test(screen);
  if (mode === 'home') {
    return (
      <StateView
        kind="empty"
        title={t(purchasing ? 'ui.purchasing.business_only' : 'ui.sales.business_only')}
      />
    );
  }
  const profile = { mode: mode ?? null, permissions: permissions ?? null };
  const access: TradeAccess = {
    can: (permission) => permissions === undefined || permissions.includes(permission),
    canWrite,
    userId: userId ?? null,
  };
  // The form of a new purchase order is for the buyer; the other gates are the gates of the navigation.
  const allowed =
    navGateAllows(TRADE_GATES[screen], profile) &&
    (screen !== 'E75N' || (canWrite && access.can('purchasing.manage'))) &&
    (screen !== 'E67N' || canWrite);
  if (!allowed) {
    return (
      <StateView
        kind="error"
        title={t(purchasing ? 'ui.purchasing.section' : 'ui.sales.nav_group')}
        description={t('ui.purchasing.error_permission')}
      />
    );
  }

  const common = { workspaceId, access };
  switch (screen) {
    case 'E65':
      return <CustomersScreen {...common} onOpen={(id) => go(customerHash(id))} />;
    case 'E65D':
      return params.customerId ? (
        <CustomerDetailScreen
          key={params.customerId}
          {...common}
          customerId={params.customerId}
          onOrder={(id) => go(salesOrderHash(id))}
        />
      ) : null;
    case 'E67':
      return (
        <SalesOrdersScreen key={params.customer ?? ''} {...common} customerId={params.customer} />
      );
    case 'E67N':
      return (
        <TradePage title={t('ui.sales_order.new')}>
          <SalesOrderForm
            workspaceId={workspaceId}
            order={null}
            customerId={params.customer}
            onSaved={(order) => go(salesOrderHash(order.id))}
            onCancel={() => go(salesOrdersHash())}
            onStale={() => go(salesOrdersHash())}
          />
        </TradePage>
      );
    case 'E67D':
      return params.orderId ? (
        <SalesOrderScreen
          key={params.orderId}
          {...common}
          orderId={params.orderId}
          onOpen={(id) => go(salesOrderHash(id))}
        />
      ) : null;
    case 'E85':
      return (
        <ComplaintsScreen
          key={`${params.customer ?? ''}:${params.lot ?? ''}`}
          {...common}
          customerId={params.customer}
          lotId={params.lot}
          onOpen={(id) => go(complaintHash(id))}
        />
      );
    case 'E85R':
      return <ComplaintReportScreen workspaceId={workspaceId} />;
    case 'E85D':
      return params.complaintId ? (
        <ComplaintScreen
          key={params.complaintId}
          {...common}
          complaintId={params.complaintId}
          onReturn={(id) => go(returnHash(id))}
        />
      ) : null;
    case 'E87':
      return <ReturnsScreen {...common} onOpen={(id) => go(returnHash(id))} />;
    case 'E87D':
      return params.returnId ? (
        <ReturnScreen key={params.returnId} {...common} returnId={params.returnId} />
      ) : null;
    case 'E68':
      return <FinishedStockScreen {...common} />;
    case 'E77':
      return <PackagingOrdersScreen {...common} onOpen={(id) => go(packagingOrderHash(id))} />;
    case 'E77D':
      return params.orderId ? (
        <PackagingOrderScreen key={params.orderId} {...common} orderId={params.orderId} />
      ) : null;
    case 'E78':
      return params.lotId ? (
        <FinishedLotScreen key={params.lotId} {...common} lotId={params.lotId} />
      ) : null;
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
