import type { SearchHit } from '../search/api';

/**
 * Hash links of the screen routes in `SCREEN_ROUTES`. Screens and the shell use these
 * builders, so that a link and its route pattern stay the same.
 */

export const NEW_RECIPE_HASH = '#/recipes/new';
export const NEW_ALTERNATIVE_RECIPE_HASH = '#/recipes/new/alternative';
export const SEARCH_HASH = '#/search';
export const STYLE_GUIDE_COMPARE_HASH = '#/style-guides/compare';
export const PRODUCTION_BOARD_HASH = '#/production';
export const INVENTORY_HASH = '#/stock/inventory';
export const STOCK_RECEIVING_HASH = '#/stock/receiving';
export const CONNECTED_APPS_HASH = '#/settings/connected-apps';
export const HELP_HASH = '#/help';
export const RECIPES_HASH = '#/recipes';
export const BATCHES_HASH = '#/batches';
// Settings > Data (recently deleted records). It has no E key and no module.
export const DATA_HASH = '#/settings/data';
export const MASH_HASH = '#/recipes/mash';

/** The hash route of one recipe (E02 reader). */
export function recipeHash(recipeId: string): string {
  return `#/recipes/${encodeURIComponent(recipeId)}`;
}

/** The hash route that starts a batch from a recipe (E46). */
export function startBatchHash(recipeId: string): string {
  return `${recipeHash(recipeId)}/start-batch`;
}

/** The hash route of the detail screen of a tank (E49). */
export function vesselHash(vesselId: string): string {
  return `#/vessels/${encodeURIComponent(vesselId)}`;
}

/** The hash route of the CIP record form of a tank (E22). */
export function vesselCipHash(vesselId: string): string {
  return `#/production/cip?vessel=${encodeURIComponent(vesselId)}`;
}

/** The hash route of the label information of a keg (E44). */
export function containerLabelHash(containerId: string): string {
  return `#/containers/${encodeURIComponent(containerId)}/label`;
}

/** The hash route of the fermentation profile editor (E27); no id opens a new profile. */
export function fermentationProfileHash(profileId?: string): string {
  const path = '#/fermentation-profiles';
  return profileId ? `${path}?${new URLSearchParams({ profileId }).toString()}` : path;
}

/** The hash route of one batch (E15 summary). */
export function batchHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}`;
}

/** E04: the brew day of one batch. */
export function brewDayHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}/brew-day`;
}

/** The hash route of the fermentation readings of a batch (E06). */
export function fermentationHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}/fermentation`;
}

/** The hash route of the quality and release screen of a batch (E21). */
export function qualityHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}/quality`;
}

/** The hash route of the scaling screen of a recipe version (E47). */
export function scaleHash(versionId: string): string {
  return `#/recipes/${encodeURIComponent(versionId)}/scale`;
}

/** The hash route of the water and mash pH screen of a recipe version (E12). */
export function waterHash(versionId: string): string {
  return `#/recipes/${encodeURIComponent(versionId)}/water`;
}

/** The hash route of the boil program of a recipe version (E03). */
export function boilHash(versionId: string): string {
  return `#/recipes/${encodeURIComponent(versionId)}/boil`;
}

/** The hash route of the paper transfer of a batch (E05). */
export function paperTransferHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}/paper`;
}

/** The hash route of the printable brew sheet of a batch (E05). */
export function brewSheetHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}/brew-sheet`;
}

/** The hash route of the ingredient deviations of a batch (E43). */
export function batchDeviationsHash(batchId: string): string {
  return `#/batches/${encodeURIComponent(batchId)}/deviations`;
}

/** The hash route of the traceability of a stock lot (E50). The screen shows `lotCode`. */
export function lotTraceabilityHash(lotId: string, lotCode: string): string {
  const query = new URLSearchParams({ name: lotCode });
  return `#/lots/${encodeURIComponent(lotId)}/traceability?${query.toString()}`;
}

/** The hash route of the stock correction form (E31) with the lot selected. */
export function stockCorrectionHash(lotId: string): string {
  return `${STOCK_RECEIVING_HASH}?lot=${encodeURIComponent(lotId)}`;
}

/** The hash route of the "how it was calculated" screen of a recipe version (E51). */
export function explanationHash(versionId: string): string {
  return `#/recipes/${encodeURIComponent(versionId)}/explanation`;
}

/** The hash route that compares two recipe versions (E18). */
export function recipeCompareHash(versionId: string, otherVersionId: string): string {
  const query = new URLSearchParams({ versionId, otherVersionId });
  return `#/recipes/compare?${query.toString()}`;
}

/** The route of a search hit. Batches have no route of their own, so a batch opens the list. */
export function searchHitHash(hit: Pick<SearchHit, 'type' | 'id'>): string {
  switch (hit.type) {
    case 'recipe':
      return recipeHash(hit.id);
    case 'batch':
      return BATCHES_HASH;
    case 'ingredient':
    case 'stock':
      return INVENTORY_HASH;
    case 'customer':
      return customerHash(hit.id);
    case 'supplier':
      return supplierHash(hit.id);
    case 'sales_order':
      return salesOrderHash(hit.id);
    case 'purchase_order':
      return purchaseOrderHash(hit.id);
    case 'shipment':
      return shipmentHash(hit.id);
    case 'finished_lot':
      return finishedLotHash(hit.id);
  }
}

export const SUPPLIERS_HASH = '#/purchasing/suppliers';
export const NEW_PURCHASE_ORDER_HASH = '#/purchasing/orders/new';

/** The hash route of one supplier (E73). */
export function supplierHash(supplierId: string): string {
  return `${SUPPLIERS_HASH}/${encodeURIComponent(supplierId)}`;
}

/** The hash route of the purchase orders (E75), with the filters of the list. */
export function purchaseOrdersHash(filter: { supplier?: string; status?: string } = {}): string {
  const query = new URLSearchParams(filter).toString();
  return `#/purchasing/orders${query ? `?${query}` : ''}`;
}

/** The hash route of one purchase order (E75). */
export function purchaseOrderHash(orderId: string): string {
  return `#/purchasing/orders/${encodeURIComponent(orderId)}`;
}

/** The hash route of the expected deliveries (E76). `orderId` opens the receipt of an order. */
export function receivingHash(orderId?: string): string {
  return `#/purchasing/receiving${orderId ? `?order=${encodeURIComponent(orderId)}` : ''}`;
}

export const CUSTOMERS_HASH = '#/sales/customers';
export const CUSTOMER_IMPORT_HASH = '#/sales/customers/import';
export const FINISHED_STOCK_HASH = '#/sales/finished-stock';
export const PACKAGING_ORDERS_HASH = '#/production/packaging-orders';
export const PACKAGING_RECORD_HASH = '#/production/cip';

/** The hash route of one customer (E65). */
export function customerHash(customerId: string): string {
  return `${CUSTOMERS_HASH}/${encodeURIComponent(customerId)}`;
}

export const NEW_SALES_ORDER_HASH = '#/sales/orders/new';
export const COMPLAINT_REPORT_HASH = '#/sales/complaints/report';
export const RETURNS_HASH = '#/sales/returns';

function withFilter(hash: string, filter: Record<string, string>): string {
  const query = new URLSearchParams(filter).toString();
  return query ? `${hash}?${query}` : hash;
}

/** The hash route of the sales orders (E67), with the filter of the list. */
export function salesOrdersHash(filter: { customer?: string } = {}): string {
  return withFilter('#/sales/orders', filter);
}

/** The hash route of the form of a new sales order (E67). */
export function newSalesOrderHash(customerId: string): string {
  return withFilter(NEW_SALES_ORDER_HASH, { customer: customerId });
}

/** The hash route of one sales order (E67). */
export function salesOrderHash(orderId: string): string {
  return `#/sales/orders/${encodeURIComponent(orderId)}`;
}

/** The hash route of the complaints (E85), with the filters of the list. */
export function complaintsHash(filter: { customer?: string; lot?: string } = {}): string {
  return withFilter('#/sales/complaints', filter);
}

/** The hash route of one complaint (E85). */
export function complaintHash(complaintId: string): string {
  return `#/sales/complaints/${encodeURIComponent(complaintId)}`;
}

/** The hash route of one customer return (E87). */
export function returnHash(returnId: string): string {
  return `${RETURNS_HASH}/${encodeURIComponent(returnId)}`;
}

export const PURCHASE_REQUESTS_HASH = '#/purchasing/requests';
export const NEW_PURCHASE_REQUEST_HASH = '#/purchasing/requests/new';
export const SHIPMENTS_HASH = '#/sales/shipments';
export const NEW_SHIPMENT_HASH = '#/sales/shipments/new';
export const ACCOUNTING_EXPORT_HASH = '#/sales/accounting-export';
export const PLANNING_HASH = '#/production/planning';
export const STANDING_ORDERS_HASH = '#/production/planning/standing-orders';
export const AFFECTED_ORDERS_HASH = '#/production/planning/affected-orders';
export const SERVICE_CALENDAR_HASH = '#/service/calendar';
export const SERVICE_EQUIPMENT_HASH = '#/service/equipment';
export const CLEANING_PLANS_HASH = '#/service/cleaning-plans';
export const SERVICE_TICKETS_HASH = '#/service/tickets';
export const CHECKLIST_TEMPLATES_HASH = '#/checklists/templates';
export const NEW_CHECKLIST_TEMPLATE_HASH = '#/checklists/templates/new';
export const INSTRUCTIONS_HASH = '#/checklists/instructions';
export const CHECKLIST_TASKS_HASH = '#/checklists/tasks';
export const CHECKLIST_HISTORY_HASH = '#/checklists/history';

/** The hash route of one checklist template (E88). */
export function checklistTemplateHash(templateId: string): string {
  return `${CHECKLIST_TEMPLATES_HASH}/${encodeURIComponent(templateId)}`;
}

/** The hash route of one work instruction (E88). */
export function instructionHash(instructionId: string): string {
  return `${INSTRUCTIONS_HASH}/${encodeURIComponent(instructionId)}`;
}

/** The hash route of one filled checklist (E90). */
export function checklistRunHash(runId: string): string {
  return `${CHECKLIST_HISTORY_HASH}/${encodeURIComponent(runId)}`;
}

/** The hash route of one purchase request (E74). */
export function purchaseRequestHash(requestId: string): string {
  return `${PURCHASE_REQUESTS_HASH}/${encodeURIComponent(requestId)}`;
}

/** The hash route of one trip (E70). */
export function shipmentHash(shipmentId: string): string {
  return `${SHIPMENTS_HASH}/${encodeURIComponent(shipmentId)}`;
}

/** The hash route of the kegs at the customers (E23), with the statement of one customer. */
export function customerKegsHash(filter: { customer?: string } = {}): string {
  return withFilter('#/sales/kegs', filter);
}

/** The hash route of the supply and demand of one product (E80). */
export function planProductHash(productId: string): string {
  return `${PLANNING_HASH}/products/${encodeURIComponent(productId)}`;
}

/** The hash route of one equipment at the customers (E82). */
export function serviceEquipmentHash(equipmentId: string): string {
  return `${SERVICE_EQUIPMENT_HASH}/${encodeURIComponent(equipmentId)}`;
}

/** The hash route of one service ticket (E83). */
export function serviceTicketHash(ticketId: string): string {
  return `${SERVICE_TICKETS_HASH}/${encodeURIComponent(ticketId)}`;
}

/** The hash route of one finished-goods lot (E78). */
export function finishedLotHash(lotId: string): string {
  return `${FINISHED_STOCK_HASH}/${encodeURIComponent(lotId)}`;
}

/** The hash route of one packaging work order (E77). */
export function packagingOrderHash(orderId: string): string {
  return `${PACKAGING_ORDERS_HASH}/${encodeURIComponent(orderId)}`;
}
