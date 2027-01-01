import { apiFetch, apiFetchBlob, apiFetchResponse } from '../api/client';
import {
  create,
  patch,
  path,
  step,
  withQuery,
  type Page,
  type PurchaseOrder,
  type Query,
  type Schemas,
} from './api';

export type PurchaseRequest = Schemas['PurchaseRequest'];
export type NewPurchaseRequest = Schemas['NewPurchaseRequest'];
export type ConvertRequest = Schemas['ConvertRequest'];
export type ReorderSuggestion = Schemas['ReorderSuggestion'];
export type Vehicle = Schemas['Vehicle'];
export type NewVehicle = Schemas['NewVehicle'];
export type Shipment = Schemas['Shipment'];
export type NewShipment = Schemas['NewShipment'];
export type ShipmentStop = Schemas['ShipmentStop'];
export type ShipmentLoad = Schemas['ShipmentLoad'];
export type NewDelivery = Schemas['NewDelivery'];
export type ShippableOrder = Schemas['ShippableOrder'];
export type KegPosition = Schemas['KegPosition'];
export type KegBalance = Schemas['KegBalance'];
export type KegLoss = Schemas['KegLoss'];
export type KegSettings = Schemas['KegSettings'];
export type KegStatement = Schemas['KegStatement'];
export type PlanProduct = Schemas['PlanProduct'];
export type PlanProductDetail = Schemas['PlanProductDetail'];
export type DemandItem = Schemas['DemandItem'];
export type BrewSuggestion = Schemas['BrewSuggestion'];
export type AcceptSuggestion = Schemas['AcceptSuggestion'];
export type StandingOrder = Schemas['StandingOrder'];
export type NewStandingOrder = Schemas['NewStandingOrder'];
export type CustomerEquipment = Schemas['CustomerEquipment'];
export type EquipmentDetail = Schemas['EquipmentDetail'];
export type NewCustomerEquipment = Schemas['NewCustomerEquipment'];
export type NewHandover = Schemas['NewHandover'];
export type CleaningPlan = Schemas['CleaningPlan'];
export type NewCleaningPlan = Schemas['NewCleaningPlan'];
export type ServiceTicket = Schemas['ServiceTicket'];
export type TicketDetail = Schemas['TicketDetail'];
export type NewServiceTicket = Schemas['NewServiceTicket'];
export type TicketStep = Schemas['TicketStep'];
export type AccountingExport = Schemas['AccountingExport'];
export type NewAccountingExport = Schemas['NewAccountingExport'];
export type ExportMapping = Schemas['ExportMapping'];
export type NewExportMapping = Schemas['NewExportMapping'];
export type SalesReport = Schemas['SalesReport'];

/** A value without a version field: the version is only in the `ETag` header. */
export interface Tagged<T> {
  value: T;
  etag: string | undefined;
}

async function tagged<T>(url: string, signal?: AbortSignal): Promise<Tagged<T>> {
  const response = await apiFetchResponse(url, { signal });
  return { value: (await response.json()) as T, etag: response.headers.get('ETag') ?? undefined };
}

function put<T>(url: string, body: unknown, ifMatch?: string): Promise<T> {
  return apiFetch(url, { method: 'PUT', body, ifMatch });
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// --- purchase requests -----------------------------------------------------------------------

export function listRequests(
  ws: string,
  query: Query<'purchaserequest_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<PurchaseRequest>>(withQuery(path(ws, 'purchase-requests'), query), {
    signal,
  });
}

export function getRequest(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<PurchaseRequest>(path(ws, 'purchase-requests', id), { signal });
}

export function createRequest(ws: string, body: NewPurchaseRequest, key: string) {
  return create<PurchaseRequest>(path(ws, 'purchase-requests'), body, key);
}

export function updateRequest(
  ws: string,
  before: PurchaseRequest,
  body: Partial<NewPurchaseRequest>,
) {
  return patch<PurchaseRequest>(path(ws, 'purchase-requests', before.id), body, before.version);
}

export function stepRequest(ws: string, before: PurchaseRequest, action: 'submit' | 'cancel') {
  const url = path(ws, 'purchase-requests', before.id, 'status');
  return step<PurchaseRequest>(url, before.version, { action });
}

export function decideRequest(ws: string, before: PurchaseRequest, body: Schemas['OrderDecision']) {
  const url = path(ws, 'purchase-requests', before.id, 'decision');
  return step<PurchaseRequest>(url, before.version, body);
}

export function convertRequest(ws: string, before: PurchaseRequest, body: ConvertRequest) {
  const url = path(ws, 'purchase-requests', before.id, 'orders');
  return step<{ request: PurchaseRequest; orders: PurchaseOrder[] }>(url, before.version, body);
}

export function listReorderSuggestions(ws: string, signal?: AbortSignal) {
  return apiFetch<ReorderSuggestion[]>(path(ws, 'reorder-suggestions'), { signal });
}

// --- vehicles and shipments ------------------------------------------------------------------

export function listVehicles(ws: string, signal?: AbortSignal) {
  return apiFetch<Vehicle[]>(path(ws, 'vehicles'), { signal });
}

export function createVehicle(ws: string, body: NewVehicle, key: string) {
  return create<Vehicle>(path(ws, 'vehicles'), body, key);
}

export function updateVehicle(ws: string, before: Vehicle, body: Partial<NewVehicle>) {
  return patch<Vehicle>(path(ws, 'vehicles', before.id), body, before.version);
}

export function listShippableOrders(
  ws: string,
  query: Query<'shippableorder_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<ShippableOrder[]>(withQuery(path(ws, 'shippable-orders'), query), { signal });
}

export function listShipments(ws: string, query: Query<'shipment_list'>, signal?: AbortSignal) {
  return apiFetch<Page<Shipment>>(withQuery(path(ws, 'shipments'), query), { signal });
}

export function getShipment(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<Shipment>(path(ws, 'shipments', id), { signal });
}

export function createShipment(ws: string, body: NewShipment, key: string) {
  return create<Shipment>(path(ws, 'shipments'), body, key);
}

export function updateShipment(ws: string, before: Shipment, body: Partial<NewShipment>) {
  return patch<Shipment>(path(ws, 'shipments', before.id), body, before.version);
}

export function stepShipment(ws: string, before: Shipment, body: Schemas['ShipmentStep']) {
  return step<Shipment>(path(ws, 'shipments', before.id, 'status'), before.version, body);
}

export function closeShipment(ws: string, before: Shipment, body: Schemas['ShipmentClose']) {
  return step<Shipment>(path(ws, 'shipments', before.id, 'close'), before.version, body);
}

export function loadStop(
  ws: string,
  shipmentId: string,
  stopId: string,
  body: Schemas['NewShipmentLoad'],
  key: string,
) {
  return create<Shipment>(path(ws, 'shipments', shipmentId, 'stops', stopId, 'loads'), body, key);
}

export function unloadStop(ws: string, shipmentId: string, loadId: string) {
  return apiFetch<Shipment>(path(ws, 'shipments', shipmentId, 'loads', loadId), {
    method: 'DELETE',
  });
}

export function addStopKeg(
  ws: string,
  shipmentId: string,
  stopId: string,
  containerId: string,
  key: string,
) {
  const url = path(ws, 'shipments', shipmentId, 'stops', stopId, 'kegs');
  return create<Shipment>(url, { container_id: containerId }, key);
}

export function removeStopKeg(ws: string, shipmentId: string, containerId: string) {
  return apiFetch<Shipment>(path(ws, 'shipments', shipmentId, 'kegs', containerId), {
    method: 'DELETE',
  });
}

export function deliverStop(
  ws: string,
  shipmentId: string,
  stopId: string,
  body: NewDelivery,
  key: string,
) {
  const url = path(ws, 'shipments', shipmentId, 'stops', stopId, 'delivery');
  return create<Shipment>(url, body, key);
}

// --- kegs at the customers -------------------------------------------------------------------

export function listKegBalances(ws: string, query: Query<'kegbalance_list'>, signal?: AbortSignal) {
  return apiFetch<Page<KegBalance>>(withQuery(path(ws, 'keg-balances'), query), { signal });
}

export function listKegPositions(
  ws: string,
  query: Query<'kegposition_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<KegPosition>>(withQuery(path(ws, 'keg-positions'), query), { signal });
}

export function returnKegs(ws: string, body: Schemas['NewKegReturns'], key: string) {
  return create<unknown>(path(ws, 'keg-returns'), body, key);
}

export function importKegs(ws: string, body: Schemas['KegImport'], key: string) {
  return create<Schemas['KegImportResult']>(path(ws, 'kegs', 'import'), body, key);
}

export function listKegLosses(ws: string, query: Query<'kegloss_list'>, signal?: AbortSignal) {
  return apiFetch<Page<KegLoss>>(withQuery(path(ws, 'keg-losses'), query), { signal });
}

export function reportKegLoss(ws: string, body: Schemas['NewKegLoss'], key: string) {
  return create<KegLoss>(path(ws, 'keg-losses'), body, key);
}

export function decideKegLoss(ws: string, before: KegLoss, body: Schemas['KegLossDecision']) {
  return step<KegLoss>(path(ws, 'keg-losses', before.id, 'decision'), before.version, body);
}

export function getKegSettings(ws: string, signal?: AbortSignal) {
  return tagged<KegSettings>(path(ws, 'keg-settings'), signal);
}

export function updateKegSettings(ws: string, before: Tagged<KegSettings>, body: KegSettings) {
  return put<KegSettings>(path(ws, 'keg-settings'), body, before.etag);
}

export interface Period {
  from: string;
  to: string;
}

export function getKegStatement(
  ws: string,
  customerId: string,
  query: Period,
  signal?: AbortSignal,
) {
  return apiFetch<KegStatement>(
    withQuery(path(ws, 'customers', customerId, 'keg-statement'), query),
    { signal },
  );
}

export function getKegStatementFile(
  ws: string,
  customerId: string,
  format: 'pdf' | 'xlsx',
  query: Period & { lang: string },
) {
  return apiFetchBlob(
    withQuery(path(ws, 'customers', customerId, 'keg-statement', format), query),
    {},
    format === 'pdf' ? 'application/pdf' : XLSX,
  );
}

// --- planning --------------------------------------------------------------------------------

export function listPlanBoard(ws: string, query: Query<'planboard_list'>, signal?: AbortSignal) {
  return apiFetch<Page<PlanProduct>>(withQuery(path(ws, 'planning', 'board'), query), { signal });
}

export function getPlanProduct(ws: string, productId: string, weeks: number, signal?: AbortSignal) {
  return apiFetch<PlanProductDetail>(
    withQuery(path(ws, 'planning', 'products', productId), { weeks }),
    { signal },
  );
}

/** The server takes the last value: the minimum has no version on the plan. */
export function setProductMinimum(ws: string, productId: string, minimum: number) {
  return put<Schemas['ProductMinimum']>(path(ws, 'planning', 'products', productId, 'minimum'), {
    min_quantity: minimum,
  });
}

export function getEarliestDelivery(
  ws: string,
  query: Query<'plandelivery_get'>,
  signal?: AbortSignal,
) {
  return apiFetch<Schemas['EarliestDelivery']>(
    withQuery(path(ws, 'planning', 'earliest-delivery'), query),
    { signal },
  );
}

export function listBrewSuggestions(ws: string, weeks: number, signal?: AbortSignal) {
  return apiFetch<BrewSuggestion[]>(
    withQuery(path(ws, 'planning', 'brew-suggestions'), { weeks }),
    { signal },
  );
}

export function acceptSuggestion(ws: string, body: AcceptSuggestion, key: string) {
  const url = path(ws, 'planning', 'brew-suggestions', 'accept');
  return create<Schemas['AcceptedSuggestion']>(url, body, key);
}

export function requestPlanMaterials(ws: string, key: string) {
  return create<PurchaseRequest>(path(ws, 'planning', 'purchase-request'), undefined, key);
}

export function getAffectedOrders(ws: string, signal?: AbortSignal) {
  return apiFetch<Schemas['AffectedOrders']>(path(ws, 'planning', 'affected-orders'), { signal });
}

export function listStandingOrders(
  ws: string,
  query: Query<'standingorder_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<StandingOrder>>(withQuery(path(ws, 'planning', 'standing-orders'), query), {
    signal,
  });
}

export function createStandingOrder(ws: string, body: NewStandingOrder, key: string) {
  return create<StandingOrder>(path(ws, 'planning', 'standing-orders'), body, key);
}

export function updateStandingOrder(
  ws: string,
  before: StandingOrder,
  body: Partial<NewStandingOrder>,
) {
  const url = path(ws, 'planning', 'standing-orders', before.id);
  return patch<StandingOrder>(url, body, before.version);
}

// --- equipment and tap service ---------------------------------------------------------------

export function listEquipment(
  ws: string,
  query: Query<'customerequipment_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<CustomerEquipment>>(withQuery(path(ws, 'service', 'equipment'), query), {
    signal,
  });
}

export function getEquipment(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<EquipmentDetail>(path(ws, 'service', 'equipment', id), { signal });
}

export function createEquipment(ws: string, body: NewCustomerEquipment, key: string) {
  return create<CustomerEquipment>(path(ws, 'service', 'equipment'), body, key);
}

export function updateEquipment(
  ws: string,
  before: CustomerEquipment,
  body: Partial<NewCustomerEquipment>,
) {
  return patch<CustomerEquipment>(
    path(ws, 'service', 'equipment', before.id),
    body,
    before.version,
  );
}

export function assignEquipment(
  ws: string,
  before: CustomerEquipment,
  body: Schemas['EquipmentAssignment'],
) {
  const url = path(ws, 'service', 'equipment', before.id, 'assign');
  return step<EquipmentDetail>(url, before.version, body);
}

export function returnEquipment(
  ws: string,
  before: CustomerEquipment,
  body: Schemas['EquipmentReturn'],
) {
  const url = path(ws, 'service', 'equipment', before.id, 'return');
  return step<EquipmentDetail>(url, before.version, body);
}

export function listCleaningPlans(
  ws: string,
  query: Query<'cleaningplan_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<CleaningPlan>>(withQuery(path(ws, 'service', 'cleaning-plans'), query), {
    signal,
  });
}

export function createCleaningPlan(ws: string, body: NewCleaningPlan, key: string) {
  return create<CleaningPlan>(path(ws, 'service', 'cleaning-plans'), body, key);
}

export function updateCleaningPlan(
  ws: string,
  before: CleaningPlan,
  body: Partial<NewCleaningPlan>,
) {
  return patch<CleaningPlan>(
    path(ws, 'service', 'cleaning-plans', before.id),
    body,
    before.version,
  );
}

export function recordCleaning(
  ws: string,
  planId: string,
  body: Schemas['NewCleaning'],
  key: string,
) {
  const url = path(ws, 'service', 'cleaning-plans', planId, 'cleanings');
  return create<CleaningPlan>(url, body, key);
}

export function listTickets(ws: string, query: Query<'serviceticket_list'>, signal?: AbortSignal) {
  return apiFetch<Page<ServiceTicket>>(withQuery(path(ws, 'service', 'tickets'), query), {
    signal,
  });
}

export function getTicket(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<TicketDetail>(path(ws, 'service', 'tickets', id), { signal });
}

export function createTicket(ws: string, body: NewServiceTicket, key: string) {
  return create<ServiceTicket>(path(ws, 'service', 'tickets'), body, key);
}

export function updateTicket(ws: string, before: ServiceTicket, body: Partial<NewServiceTicket>) {
  return patch<ServiceTicket>(path(ws, 'service', 'tickets', before.id), body, before.version);
}

export function stepTicket(ws: string, before: ServiceTicket, body: TicketStep) {
  return step<ServiceTicket>(
    path(ws, 'service', 'tickets', before.id, 'status'),
    before.version,
    body,
  );
}

export function listServiceCalendar(ws: string, from: string, until: string, signal?: AbortSignal) {
  return apiFetch<Schemas['ServiceCalendarItem'][]>(
    withQuery(path(ws, 'service', 'calendar'), { from, until }),
    { signal },
  );
}

export function listServiceHistory(
  ws: string,
  customerId: string,
  cursor?: string,
  signal?: AbortSignal,
) {
  return apiFetch<Page<Schemas['ServiceHistoryItem']>>(
    withQuery(path(ws, 'service', 'customers', customerId, 'history'), { cursor }),
    { signal },
  );
}

// --- accounting export and reports -----------------------------------------------------------

export function listAccountingExports(
  ws: string,
  query: Query<'accountingexport_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<AccountingExport>>(withQuery(path(ws, 'accounting', 'exports'), query), {
    signal,
  });
}

export function createAccountingExport(ws: string, body: NewAccountingExport, key: string) {
  return create<AccountingExport>(path(ws, 'accounting', 'exports'), body, key);
}

export function getAccountingFile(ws: string, id: string, format: 'xlsx' | 'csv') {
  return apiFetchBlob(
    withQuery(path(ws, 'accounting', 'exports', id, 'file'), { format }),
    {},
    format === 'csv' ? 'text/csv' : XLSX,
  );
}

export function getExportMapping(ws: string, kind: string, signal?: AbortSignal) {
  return tagged<ExportMapping>(path(ws, 'accounting', 'mappings', kind), signal);
}

export function updateExportMapping(
  ws: string,
  before: Tagged<ExportMapping>,
  body: NewExportMapping,
) {
  return put<ExportMapping>(
    path(ws, 'accounting', 'mappings', before.value.kind),
    body,
    before.etag,
  );
}

export function getSalesReport(ws: string, query: Query<'salesreport_get'>, signal?: AbortSignal) {
  return apiFetch<SalesReport>(withQuery(path(ws, 'reports', 'sales'), query), { signal });
}

export function getDeliveryReport(ws: string, query: Period, signal?: AbortSignal) {
  return apiFetch<Schemas['DeliveryReport']>(withQuery(path(ws, 'reports', 'deliveries'), query), {
    signal,
  });
}

export function listDormantCustomers(ws: string, days: number, signal?: AbortSignal) {
  return apiFetch<Schemas['DormantCustomer'][]>(
    withQuery(path(ws, 'reports', 'dormant-customers'), { days }),
    { signal },
  );
}
