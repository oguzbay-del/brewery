import { useTranslate } from '../i18n/useText';
import { StateView } from '../kit';
import { navGateAllows, TRADE_GATES, type TradeScreenKey } from '../shell/navigation';
import {
  CHECKLIST_TEMPLATES_HASH,
  checklistTemplateHash,
  complaintHash,
  customerHash,
  instructionHash,
  packagingOrderHash,
  PURCHASE_REQUESTS_HASH,
  purchaseOrderHash,
  purchaseOrdersHash,
  purchaseRequestHash,
  returnHash,
  salesOrderHash,
  salesOrdersHash,
  serviceEquipmentHash,
  serviceTicketHash,
  SHIPMENTS_HASH,
  shipmentHash,
  supplierHash,
} from '../shell/screenLinks';
import type { WorkspaceMode } from '../workspace/useWorkspace';
import { AccountingScreen } from './AccountingScreen';
import { AffectedOrdersScreen } from './AffectedOrdersScreen';
import { ApprovalSettingsScreen } from './ApprovalSettingsScreen';
import { ChecklistHistoryScreen } from './ChecklistHistoryScreen';
import { ChecklistRunScreen } from './ChecklistRunScreen';
import { ChecklistTasksScreen } from './ChecklistTasksScreen';
import { ChecklistTemplateForm } from './ChecklistTemplateForm';
import { ChecklistTemplateScreen } from './ChecklistTemplateScreen';
import { ChecklistTemplatesScreen } from './ChecklistTemplatesScreen';
import { CleaningPlansScreen } from './CleaningPlansScreen';
import { ComplaintReportScreen } from './ComplaintReportScreen';
import { ComplaintScreen } from './ComplaintScreen';
import { ComplaintsScreen } from './ComplaintsScreen';
import { CustomerDetailScreen } from './CustomerDetailScreen';
import { CustomerImportScreen } from './CustomerImportScreen';
import { CustomersScreen } from './CustomersScreen';
import { EquipmentListScreen } from './EquipmentListScreen';
import { EquipmentScreen } from './EquipmentScreen';
import { FinishedLotScreen } from './FinishedLotScreen';
import { FinishedStockScreen } from './FinishedStockScreen';
import { InstructionScreen } from './InstructionScreen';
import { InstructionsScreen } from './InstructionsScreen';
import { ItemsScreen } from './ItemsScreen';
import { KegsScreen } from './KegsScreen';
import { OrderDetailScreen } from './OrderDetailScreen';
import { OrderForm } from './OrderForm';
import { OrdersScreen } from './OrdersScreen';
import { PackagingOrderScreen } from './PackagingOrderScreen';
import { PackagingOrdersScreen } from './PackagingOrdersScreen';
import { TradePage } from './parts';
import { PlanBoardScreen } from './PlanBoardScreen';
import { PlanProductScreen } from './PlanProductScreen';
import { PriceListsScreen } from './PriceListsScreen';
import { ProductsScreen } from './ProductsScreen';
import { ReceivingScreen } from './ReceivingScreen';
import { RequestForm } from './RequestForm';
import { RequestScreen } from './RequestScreen';
import { RequestsScreen } from './RequestsScreen';
import { ReturnScreen } from './ReturnScreen';
import { ReturnsScreen } from './ReturnsScreen';
import { SalesOrderForm } from './SalesOrderForm';
import { SalesOrderScreen } from './SalesOrderScreen';
import { SalesOrdersScreen } from './SalesOrdersScreen';
import { ServiceCalendarScreen } from './ServiceCalendarScreen';
import { ShipmentForm } from './ShipmentForm';
import { ShipmentScreen } from './ShipmentScreen';
import { ShipmentsScreen } from './ShipmentsScreen';
import { StandingOrdersScreen } from './StandingOrdersScreen';
import { SupplierDetailScreen } from './SupplierDetailScreen';
import { SuppliersScreen } from './SuppliersScreen';
import { plansTrips, type TradeAccess } from './support';
import { TicketScreen } from './TicketScreen';
import { TicketsScreen } from './TicketsScreen';
import { TradeReportsScreen } from './TradeReportsScreen';
import { VehiclesScreen } from './VehiclesScreen';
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

/** The sales, delivery, planning, service, packaging, purchasing and checklist screens (E65-E90) and their settings. Business mode only. */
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
  const purchasing = /^E(73|74|75|76|08)/.test(screen);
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
    (screen !== 'E70N' || (canWrite && plansTrips(access))) &&
    (!['E65I', 'E67N', 'E74N', 'E88N'].includes(screen) || canWrite);
  if (!allowed) {
    return (
      <StateView
        kind="error"
        title={t(
          purchasing
            ? 'ui.purchasing.section'
            : /^E(88|90)/.test(screen)
              ? 'ui.checklists.section'
              : 'ui.sales.nav_group',
        )}
        description={t('ui.purchasing.error_permission')}
      />
    );
  }

  const common = { workspaceId, access };
  switch (screen) {
    case 'E65':
      return <CustomersScreen {...common} onOpen={(id) => go(customerHash(id))} />;
    case 'E65I':
      return <CustomerImportScreen workspaceId={workspaceId} />;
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
            access={access}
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
    case 'E70':
      return <ShipmentsScreen {...common} />;
    case 'E70N':
      return (
        <TradePage title={t('ui.shipment.new')}>
          <ShipmentForm
            {...common}
            trip={null}
            onSaved={(trip) => go(shipmentHash(trip.id))}
            onCancel={() => go(SHIPMENTS_HASH)}
            onStale={() => go(SHIPMENTS_HASH)}
          />
        </TradePage>
      );
    case 'E70D':
      return params.shipmentId ? (
        <ShipmentScreen key={params.shipmentId} {...common} shipmentId={params.shipmentId} />
      ) : null;
    case 'E23C':
      return <KegsScreen key={params.customer ?? ''} {...common} customerId={params.customer} />;
    case 'E26S':
      return <TradeReportsScreen {...common} />;
    case 'E26A':
      return <AccountingScreen {...common} />;
    case 'E74':
      return <RequestsScreen {...common} onOpen={(id) => go(purchaseRequestHash(id))} />;
    case 'E74N':
      return (
        <TradePage title={t('ui.request.new')}>
          <RequestForm
            {...common}
            request={null}
            onSaved={(request) => go(purchaseRequestHash(request.id))}
            onCancel={() => go(PURCHASE_REQUESTS_HASH)}
            onStale={() => go(PURCHASE_REQUESTS_HASH)}
          />
        </TradePage>
      );
    case 'E74D':
      return params.requestId ? (
        <RequestScreen key={params.requestId} {...common} requestId={params.requestId} />
      ) : null;
    case 'E79':
      return <PlanBoardScreen {...common} />;
    case 'E79S':
      return <StandingOrdersScreen {...common} />;
    case 'E80':
      return params.productId ? (
        <PlanProductScreen key={params.productId} {...common} productId={params.productId} />
      ) : null;
    case 'E81':
      return <AffectedOrdersScreen {...common} />;
    case 'E82':
      return <EquipmentListScreen {...common} onOpen={(id) => go(serviceEquipmentHash(id))} />;
    case 'E82D':
      return params.equipmentId ? (
        <EquipmentScreen key={params.equipmentId} {...common} equipmentId={params.equipmentId} />
      ) : null;
    case 'E83':
      return <ServiceCalendarScreen {...common} />;
    case 'E83P':
      return <CleaningPlansScreen {...common} />;
    case 'E83T':
      return <TicketsScreen {...common} onOpen={(id) => go(serviceTicketHash(id))} />;
    case 'E83D':
      return params.ticketId ? (
        <TicketScreen key={params.ticketId} {...common} ticketId={params.ticketId} />
      ) : null;
    case 'E88':
      return <ChecklistTemplatesScreen {...common} />;
    case 'E88N':
      return (
        <TradePage title={t('ui.checklists.new_template')}>
          <ChecklistTemplateForm
            workspaceId={workspaceId}
            template={null}
            onSaved={(template) => go(checklistTemplateHash(template.id))}
            onCancel={() => go(CHECKLIST_TEMPLATES_HASH)}
            onStale={() => go(CHECKLIST_TEMPLATES_HASH)}
          />
        </TradePage>
      );
    case 'E88D':
      return params.templateId ? (
        <ChecklistTemplateScreen
          key={params.templateId}
          {...common}
          templateId={params.templateId}
        />
      ) : null;
    case 'E88I':
      return <InstructionsScreen {...common} onOpen={(id) => go(instructionHash(id))} />;
    case 'E88V':
      return params.instructionId ? (
        <InstructionScreen
          key={params.instructionId}
          {...common}
          instructionId={params.instructionId}
        />
      ) : null;
    case 'E90T':
      return <ChecklistTasksScreen {...common} />;
    case 'E90':
      return <ChecklistHistoryScreen {...common} />;
    case 'E90D':
      return params.runId ? (
        <ChecklistRunScreen key={params.runId} {...common} runId={params.runId} />
      ) : null;
    case 'E08V':
      return <VehiclesScreen {...common} />;
    case 'E08I':
      return <ItemsScreen {...common} />;
    case 'E08W':
      return <WarehousesScreen {...common} />;
    case 'E08F':
      return <ProductsScreen {...common} />;
    case 'E66':
      return <PriceListsScreen {...common} />;
    case 'E08L':
      return <ApprovalSettingsScreen {...common} />;
  }
}
