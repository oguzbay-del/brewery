//! Shipments and deliveries (PS8 and PS9, #2270, #2271, migrations 0302, 0303 and 0316): vehicles, trips, picking,
//! loading, delivery and the count at the end of a trip.
//!
//! A trip goes `planned`, `loading`, `in_transit`, `returned`, `closed`, or it is `cancelled`. One
//! stop is one sales order, and an order is on one open trip at a time. A load line holds its own
//! reservation, so two trips cannot load the same package. The stock moves only when the trip
//! departs (`ship`) and when it closes (`return`). A trip closes only when loaded = delivered +
//! returned, or when a person with the full right gives a reason for the difference.
//!
//! A keg with a serial number is scanned one by one onto its load line and goes with the packages;
//! `keg_tracking.rs` moves the kegs, their deposits and the empty kegs of a stop.
//!
//! Row locks always go in this order: shipment, orders by id, customers, lots by id, reservations,
//! kegs by id.
//!
//! Who sees what (scope v2, section 7): the office and the warehouse do everything. A driver uses
//! only the own trips: load, depart, deliver, return. Field sales reads the trips with the stops of
//! its own customers. A reader sees no address, contact, receiver or note. No answer has a price.
//!
//! Not here: the delivery note
//! as PDF and e-mail, and the export to accounting.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{delete, get, patch, post},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use std::collections::BTreeMap;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    customers::{MANAGE_PERMISSION, OFFICE_PERMISSION, VIEW_PERMISSION, audit_masked, one_of},
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    finished_stock,
    keg_tracking::{self, Handover, KegRef, KegReturn, ShipmentKeg, StopReturn},
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    purchase_orders::{next_number, reason_of},
    recipe_org::conflict,
    sales_orders::{self, SalesOrder},
    trade_master::{audit, constraint_error, done, optional, patched, text},
};

const DELIVER_PERMISSION: &str = "delivery.perform";
const WAREHOUSE_PERMISSION: &str = "warehouse.manage";
/// Attachment record kind of the signature and the photos of a stop.
pub(crate) const FILES: &str = "shipment_stop";
const MAX_STOPS: usize = 100;
const STATUSES: &[&str] = &[
    "planned",
    "loading",
    "in_transit",
    "returned",
    "closed",
    "cancelled",
];
const REASONS: &[&str] = &[
    "refused",
    "customer_closed",
    "not_visited",
    "damaged",
    "wrong_goods",
    "other",
];
/// Free text of a trip; the audit chain says only that it changed.
const PERSONAL: &[&str] = &["notes", "difference_reason", "cancel_reason"];
const REFERENCE: &str = "shipment_load_line";

// --- representations ---------------------------------------------------------------------

/// A vehicle for the trips.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Vehicle {
    /// Identifier.
    pub id: Uuid,
    /// Number plate, unique in the workspace.
    pub plate: String,
    /// Name.
    pub name: Option<String>,
    /// Most weight in kg; `null` is not checked.
    pub capacity_weight_kg: Option<f64>,
    /// Most beer in litres; `null` is not checked.
    pub capacity_volume_l: Option<f64>,
    /// Most kegs and casks; `null` is not checked.
    pub capacity_kegs: Option<i32>,
    /// An inactive vehicle gets no new trip.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a new vehicle.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewVehicle {
    /// 1 to 20 characters.
    pub plate: String,
    /// Up to 200 characters.
    pub name: Option<String>,
    /// More than 0, up to 100,000.
    pub capacity_weight_kg: Option<f64>,
    /// More than 0, up to 100,000.
    pub capacity_volume_l: Option<f64>,
    /// 1 to 10,000.
    pub capacity_kegs: Option<i32>,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

fn yes() -> bool {
    true
}

/// An order that waits for a trip.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ShippableOrder {
    /// Sales order.
    pub order_id: Uuid,
    /// Number of the order.
    pub order_number: String,
    /// `approved` or `partially_delivered`.
    pub status: String,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Name of the delivery point.
    pub delivery_point_name: Option<String>,
    /// City of the delivery.
    pub city: Option<String>,
    /// District of the delivery.
    pub district: Option<String>,
    /// Wanted delivery date.
    pub requested_date: Option<NaiveDate>,
    /// Packages that are not delivered.
    pub packages: i64,
    /// Packages of these that the order holds in stock.
    pub reserved: i64,
    /// Beer in litres.
    pub volume_l: f64,
    /// Weight in kg of the products with a known weight.
    pub weight_kg: f64,
}

/// Packages to pick from a lot. The lot that expires first comes first.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ShipmentPick {
    /// Lot.
    pub lot_id: Uuid,
    /// Lot code.
    pub lot_code: String,
    /// Best-before date.
    pub expires_on: Option<NaiveDate>,
    /// Packages that the order holds in the lot.
    pub quantity: i32,
}

/// A line of the order to load.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ShipmentStopLine {
    /// Line of the sales order.
    pub order_line_id: Uuid,
    /// Product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// Packages that are not delivered.
    pub quantity: i32,
    /// Packages in the vehicle.
    pub loaded_quantity: i32,
    /// Where to take the rest.
    #[sqlx(skip)]
    pub picks: Vec<ShipmentPick>,
}

/// Packages of one lot in the vehicle.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ShipmentLoad {
    /// Identifier.
    pub id: Uuid,
    /// Line of the sales order.
    pub order_line_id: Uuid,
    /// Product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// Lot.
    pub lot_id: Uuid,
    /// Lot code.
    pub lot_code: String,
    /// Best-before date.
    pub expires_on: Option<NaiveDate>,
    /// Loaded packages.
    pub quantity: i32,
    /// Delivered packages.
    pub delivered_quantity: i32,
    /// Packages that came back to the warehouse.
    pub returned_quantity: i32,
    /// `false` when the packages can no longer ship, for example because the lot is blocked. Unload
    /// the line and pick another lot.
    pub can_ship: bool,
    /// The scanned kegs of the line.
    #[sqlx(skip)]
    pub kegs: Vec<ShipmentKeg>,
}

/// The delivery at a stop.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Delivery {
    /// Identifier.
    pub id: Uuid,
    /// Identifier that the client gave.
    pub client_delivery_id: Uuid,
    /// `delivered`, `partial` or `refused`.
    pub outcome: String,
    /// Why not everything was delivered: `refused`, `customer_closed`, `not_visited`, `damaged`,
    /// `wrong_goods` or `other`.
    pub reason_code: Option<String>,
    /// More about the reason.
    pub reason_note: Option<String>,
    /// Who took the goods.
    pub receiver_name: Option<String>,
    /// Attachment with the signature.
    pub signature_file_id: Option<Uuid>,
    /// When.
    pub delivered_at: DateTime<Utc>,
    /// Where, if the person allowed it.
    pub latitude: Option<f64>,
    /// Where, if the person allowed it.
    pub longitude: Option<f64>,
    /// Typed later from a paper list.
    pub from_paper: bool,
    /// Who saved it.
    pub created_by: Option<Uuid>,
}

/// A stop of a trip: one sales order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ShipmentStop {
    /// Identifier. Files of the stop have the record kind `shipment_stop`.
    pub id: Uuid,
    /// Position, from 1.
    pub seq: i32,
    /// Sales order.
    pub order_id: Uuid,
    /// Number of the order.
    pub order_number: String,
    /// Wanted delivery date.
    pub requested_date: Option<NaiveDate>,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Name of the delivery point.
    pub delivery_point_name: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// District.
    pub district: Option<String>,
    /// Position of the delivery point.
    pub latitude: Option<f64>,
    /// Position of the delivery point.
    pub longitude: Option<f64>,
    /// Start of the delivery hours, `HH:MM`.
    pub window_from: Option<String>,
    /// End of the delivery hours, `HH:MM`.
    pub window_to: Option<String>,
    /// How to get in.
    pub entry_note: Option<String>,
    /// Person at the customer.
    pub contact_name: Option<String>,
    /// Telephone of the person or of the customer.
    pub contact_phone: Option<String>,
    /// What to load. Empty after the departure.
    #[sqlx(skip)]
    pub lines: Vec<ShipmentStopLine>,
    /// What is in the vehicle.
    #[sqlx(skip)]
    pub loads: Vec<ShipmentLoad>,
    /// The delivery; `null` when the stop is open.
    #[sqlx(skip)]
    pub delivery: Option<Delivery>,
    /// The empty kegs that the driver took back.
    #[sqlx(skip)]
    pub collected: Vec<StopReturn>,
}

/// The load of a trip: the open packages of its orders, and after the departure the loaded ones.
#[derive(Debug, Clone, Default, Serialize, FromRow, ToSchema)]
pub struct ShipmentCargo {
    /// Packages.
    pub packages: i64,
    /// Kegs and casks.
    pub kegs: i64,
    /// Beer in litres.
    pub volume_l: f64,
    /// Weight in kg of the products with a known weight.
    pub weight_kg: f64,
    /// A product has no weight on its card.
    pub weight_unknown: bool,
}

/// A trip.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Shipment {
    /// Identifier.
    pub id: Uuid,
    /// `SVK-YYYY-NNNNN`.
    pub number: String,
    /// `planned`, `loading`, `in_transit`, `returned`, `closed` or `cancelled`.
    pub status: String,
    /// Day of the trip.
    pub planned_on: NaiveDate,
    /// Vehicle.
    pub vehicle_id: Option<Uuid>,
    /// Plate of the vehicle.
    pub vehicle_plate: Option<String>,
    /// Driver, a member of the workspace.
    pub driver_id: Option<Uuid>,
    /// When the vehicle left.
    pub departed_at: Option<DateTime<Utc>>,
    /// When it came back.
    pub returned_at: Option<DateTime<Utc>>,
    /// When the trip was closed.
    pub closed_at: Option<DateTime<Utc>>,
    /// Who counted the returned goods and closed the trip.
    pub closed_by: Option<Uuid>,
    /// Loaded packages that were not delivered and did not come back.
    pub difference: i32,
    /// Why there is a difference.
    pub difference_reason: Option<String>,
    /// Why the trip was cancelled.
    pub cancel_reason: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
    #[serde(skip)]
    capacity_weight_kg: Option<f64>,
    #[serde(skip)]
    capacity_volume_l: Option<f64>,
    #[serde(skip)]
    capacity_kegs: Option<i32>,
    /// Weight, volume and number of packages.
    #[sqlx(skip)]
    pub cargo: ShipmentCargo,
    /// `over_weight`, `over_volume`, `over_kegs` or `weight_unknown`. A warning stops nothing.
    #[sqlx(skip)]
    pub warnings: Vec<String>,
    /// Stops in their order.
    #[sqlx(skip)]
    pub stops: Vec<ShipmentStop>,
}

/// Body of a new trip.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewShipment {
    /// Day of the trip.
    pub planned_on: NaiveDate,
    /// Active vehicle. Necessary before the departure.
    pub vehicle_id: Option<Uuid>,
    /// Active member. Necessary before the departure.
    pub driver_id: Option<Uuid>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// Up to 100 sales orders in the order of the stops. Each is `approved` or
    /// `partially_delivered` and on no other open trip.
    #[serde(default)]
    pub order_ids: Vec<Uuid>,
}

const FIELDS: &[&str] = &[
    "planned_on",
    "vehicle_id",
    "driver_id",
    "notes",
    "order_ids",
];

/// A step of a trip.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ShipmentStep {
    /// `load` (start to load), `depart` (the goods leave the stock), `return` (the vehicle is
    /// back) or `cancel` (before the departure).
    pub action: String,
    /// Necessary for `cancel`, 1 to 500 characters.
    pub reason: Option<String>,
}

/// Packages to load for a stop.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewShipmentLoad {
    /// Sellable lot of a product in the order.
    pub lot_id: Uuid,
    /// 1 up to the open packages of the product.
    pub quantity: i32,
}

/// Packages of one load line.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ShipmentCount {
    /// Load line.
    pub load_line_id: Uuid,
    /// Zero or more packages.
    pub quantity: i32,
}

/// Body of a delivery.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewDelivery {
    /// The client makes it one time for each delivery. A second request with it changes nothing.
    pub client_delivery_id: Uuid,
    /// Delivered packages of every load line of the stop; 0 for a refused line.
    pub lines: Vec<ShipmentCount>,
    /// The delivered kegs. Necessary only when a line with scanned kegs is delivered in part.
    #[serde(default)]
    pub kegs: Vec<KegRef>,
    /// Empty kegs of this customer that the driver takes back.
    #[serde(default)]
    pub collected: Vec<KegReturn>,
    /// Necessary when not everything is delivered.
    pub reason_code: Option<String>,
    /// Up to 500 characters.
    pub reason_note: Option<String>,
    /// Necessary when a package is delivered, 1 to 200 characters.
    pub receiver_name: Option<String>,
    /// Uploaded attachment of this stop.
    pub signature_file_id: Option<Uuid>,
    /// Default: now. Not before the departure.
    pub delivered_at: Option<DateTime<Utc>>,
    /// Only if the person allows it, together with `longitude`.
    pub latitude: Option<f64>,
    /// Only if the person allows it.
    pub longitude: Option<f64>,
    /// Typed later from a paper list. Not for a driver; the only way after the return.
    #[serde(default)]
    pub from_paper: bool,
}

/// The count at the end of a trip.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ShipmentClose {
    /// Returned packages of every load line that is not fully delivered.
    #[serde(default)]
    pub returned: Vec<ShipmentCount>,
    /// The scanned kegs that did not come back. Necessary only when a part of a line is missing.
    #[serde(default)]
    pub missing_kegs: Vec<KegRef>,
    /// Necessary when loaded is not delivered + returned, 1 to 500 characters.
    pub reason: Option<String>,
}

/// Filter of the trip list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ShipmentFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only this driver.
    pub driver_id: Option<Uuid>,
    /// On or after this day.
    pub planned_from: Option<NaiveDate>,
    /// On or before this day.
    pub planned_until: Option<NaiveDate>,
}

/// Filter of the waiting orders.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ShippableFilter {
    /// Wanted on or before this day, or without a wanted day.
    pub requested_until: Option<NaiveDate>,
    /// Only this city (case blind).
    pub city: Option<String>,
}

// --- rights ------------------------------------------------------------------------------

/// What the caller can do with the trips.
struct Access {
    /// Plans, cancels and closes.
    full: bool,
    /// Only the trips of this driver.
    driver: Option<Uuid>,
    /// Only the stops at the customers of this person.
    rep: Option<Uuid>,
}

impl Access {
    fn of(ctx: &RequestContext) -> ApiResult<Self> {
        ctx.require(VIEW_PERMISSION)?;
        let user = ctx.identity.user_id;
        let delivers = ctx.has_permission(DELIVER_PERMISSION);
        let office = ctx.has_permission(OFFICE_PERMISSION);
        let full = delivers && (office || ctx.has_permission(WAREHOUSE_PERMISSION));
        let sells = ctx.has_permission(MANAGE_PERMISSION);
        // The brewmaster and quality read orders, but no trips.
        if !delivers && !sells && ctx.has_permission("quality.record") {
            return Err(ApiError::new(ErrorCode::Forbidden));
        }
        Ok(Self {
            full,
            driver: (delivers && !full).then_some(user),
            rep: (sells && !delivers && !office).then_some(user),
        })
    }

    /// The right to plan, cancel and close.
    fn full(ctx: &RequestContext) -> ApiResult<Self> {
        ctx.require(DELIVER_PERMISSION)?;
        let access = Self::of(ctx)?;
        if access.full {
            Ok(access)
        } else {
            Err(ApiError::new(ErrorCode::Forbidden))
        }
    }

    /// The right to work on a trip: everybody with the full right, and its driver.
    fn work(ctx: &RequestContext) -> ApiResult<Self> {
        ctx.require(DELIVER_PERMISSION)?;
        Self::of(ctx)
    }

    /// Whether the caller sees addresses, contacts, receivers and notes.
    fn personal(&self, ctx: &RequestContext) -> bool {
        self.full
            || self.driver.is_some()
            || self.rep.is_some()
            || ctx.has_permission(OFFICE_PERMISSION)
    }
}

impl Shipment {
    /// Removes what a role that only reads must not see.
    fn hide_personal(&mut self) {
        self.difference_reason = None;
        self.cancel_reason = None;
        self.notes = None;
        for s in &mut self.stops {
            s.address = None;
            s.latitude = None;
            s.longitude = None;
            s.entry_note = None;
            s.contact_name = None;
            s.contact_phone = None;
            if let Some(d) = &mut s.delivery {
                d.reason_note = None;
                d.receiver_name = None;
                d.signature_file_id = None;
                d.latitude = None;
                d.longitude = None;
            }
        }
    }

    /// The trip for the audit chain, without names and addresses.
    fn audit_value(&self) -> Value {
        let mut value = json!(self);
        value["stops"] = self
            .stops
            .iter()
            .map(|s| {
                let loads: Vec<Value> = s
                    .loads
                    .iter()
                    .map(|l| {
                        json!({"lot_id": l.lot_id, "quantity": l.quantity,
                               "delivered_quantity": l.delivered_quantity,
                               "returned_quantity": l.returned_quantity,
                               "kegs": l.kegs.iter().map(|k| (k.container_id, &k.status))
                                   .collect::<Vec<_>>()})
                    })
                    .collect();
                let collected: Vec<Uuid> = s.collected.iter().map(|k| k.container_id).collect();
                json!({"order_id": s.order_id, "loads": loads, "collected": collected,
                       "outcome": s.delivery.as_ref().map(|d| &d.outcome),
                       "reason_code": s.delivery.as_ref().and_then(|d| d.reason_code.as_ref()),
                       "from_paper": s.delivery.as_ref().map(|d| d.from_paper)})
            })
            .collect();
        value
    }

    fn stop(&self, id: Uuid) -> ApiResult<&ShipmentStop> {
        self.stops.iter().find(|s| s.id == id).ok_or_else(not_found)
    }

    fn require_status(&self, status: &str) -> ApiResult<()> {
        if self.status == status {
            Ok(())
        } else {
            Err(conflict("/status", "not_allowed_in_status"))
        }
    }
}

/// Which files of stops the caller lists: any at all, only of this driver, only of the customers
/// of this person.
pub(crate) fn file_access(ctx: &RequestContext) -> (bool, Option<Uuid>, Option<Uuid>) {
    match Access::of(ctx) {
        Ok(a) => (a.personal(ctx), a.driver, a.rep),
        Err(_) => (false, None, None),
    }
}

/// The driver and the sales person whose trips are the only ones in the search of the caller;
/// `None` when the caller reads no trips.
pub(crate) fn search_scope(ctx: &RequestContext) -> Option<(Option<Uuid>, Option<Uuid>)> {
    Access::of(ctx).ok().map(|a| (a.driver, a.rep))
}

/// The trip of a stop that the caller may see.
async fn stop_shipment(
    tx: &mut PgConnection,
    access: &Access,
    stop: Uuid,
) -> ApiResult<(String, bool)> {
    sqlx::query_as(
        "SELECT s.status, EXISTS (SELECT 1 FROM deliveries d WHERE d.stop_id = t.id) \
         FROM shipment_stops t JOIN shipments s ON s.id = t.shipment_id \
         JOIN sales_orders o ON o.id = t.order_id JOIN customers c ON c.id = o.customer_id \
         WHERE t.id = $1 AND t.deleted_at IS NULL AND ($2::uuid IS NULL OR s.driver_id = $2) \
           AND ($3::uuid IS NULL OR c.sales_rep_id = $3) FOR SHARE OF s",
    )
    .bind(stop)
    .bind(access.driver)
    .bind(access.rep)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

/// Who may read a signature or a photo of a stop.
pub(crate) async fn check_file_read(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    stop: Uuid,
) -> ApiResult<()> {
    let access = Access::of(ctx)?;
    if !access.personal(ctx) {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    stop_shipment(tx, &access, stop).await.map(|_| ())
}

/// Who may add, confirm or delete a file of a stop: its driver until the delivery is saved, and the
/// full right from the departure until the trip is closed.
pub(crate) async fn check_file_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    stop: Uuid,
) -> ApiResult<()> {
    let access = Access::work(ctx)?;
    let (status, delivered) = stop_shipment(tx, &access, stop).await.map_err(|e| {
        if e.code() == ErrorCode::NotFound {
            issue("/record_id", "not_found")
        } else {
            e
        }
    })?;
    match status.as_str() {
        "in_transit" | "returned" if access.full || !delivered => Ok(()),
        _ => Err(conflict("/record_id", "record_closed")),
    }
}

// --- reads -------------------------------------------------------------------------------

/// `$1` is the driver of [`Access`].
const SELECT: &str = "SELECT s.id, s.number, s.status, s.planned_on, s.vehicle_id, \
     v.plate AS vehicle_plate, s.driver_id, s.departed_at, s.returned_at, s.closed_at, \
     s.closed_by, s.difference, s.difference_reason, s.cancel_reason, s.notes, s.version, \
     v.capacity_weight_kg::float8 AS capacity_weight_kg, \
     v.capacity_volume_l::float8 AS capacity_volume_l, v.capacity_kegs \
     FROM shipments s LEFT JOIN vehicles v ON v.id = s.vehicle_id \
     WHERE s.deleted_at IS NULL AND ($1::uuid IS NULL OR s.driver_id = $1)";

/// A child row with the record that it belongs to.
#[derive(FromRow)]
struct Of<T> {
    parent_id: Uuid,
    #[sqlx(flatten)]
    row: T,
}

/// Reads the stops, the load and the deliveries of the trips.
async fn fill(tx: &mut PgConnection, trips: &mut [Shipment], rep: Option<Uuid>) -> ApiResult<()> {
    let ids: Vec<Uuid> = trips.iter().map(|t| t.id).collect();
    let mut stops: Vec<Of<ShipmentStop>> = sqlx::query_as(
        "SELECT t.shipment_id AS parent_id, t.id, t.seq, t.order_id, o.order_number, \
             o.requested_date, o.customer_id, coalesce(c.trade_name, c.legal_name) AS customer_name, \
             d.name AS delivery_point_name, \
             CASE WHEN d.id IS NULL THEN c.address ELSE d.address END AS address, \
             CASE WHEN d.id IS NULL THEN c.city ELSE d.city END AS city, d.district, d.latitude, \
             d.longitude, to_char(d.window_from, 'HH24:MI') AS window_from, \
             to_char(d.window_to, 'HH24:MI') AS window_to, d.entry_note, \
             k.full_name AS contact_name, coalesce(k.phone, c.phone) AS contact_phone \
         FROM shipment_stops t JOIN sales_orders o ON o.id = t.order_id \
         JOIN customers c ON c.id = o.customer_id \
         LEFT JOIN customer_delivery_points d ON d.id = o.delivery_point_id \
         LEFT JOIN LATERAL (SELECT full_name, phone FROM customer_contacts \
             WHERE customer_id = c.id ORDER BY is_primary DESC, id LIMIT 1) k ON true \
         WHERE t.shipment_id = ANY($1) AND t.deleted_at IS NULL \
           AND ($2::uuid IS NULL OR c.sales_rep_id = $2) ORDER BY t.seq",
    )
    .bind(&ids)
    .bind(rep)
    .fetch_all(&mut *tx)
    .await?;
    let stop_ids: Vec<Uuid> = stops.iter().map(|s| s.row.id).collect();
    for line in stop_lines(tx, &stop_ids).await? {
        if let Some(s) = stops.iter_mut().find(|s| s.row.id == line.parent_id) {
            s.row.lines.push(line.row);
        }
    }
    let loads: Vec<Of<ShipmentLoad>> = sqlx::query_as(
        "SELECT x.stop_id AS parent_id, x.id, x.order_line_id, l.product_id, \
             p.name AS product_name, x.lot_id, g.lot_code, g.expires_on, x.quantity, \
             x.delivered_quantity, x.returned_quantity, \
             (r.status = 'consumed' OR (r.status = 'active' AND r.quantity = x.quantity \
                 AND (g.expires_on IS NULL OR g.expires_on >= $2))) AS can_ship \
         FROM shipment_load_lines x JOIN sales_order_lines l ON l.id = x.order_line_id \
         JOIN finished_products p ON p.id = l.product_id \
         JOIN finished_goods_lots g ON g.id = x.lot_id \
         JOIN sales_order_reservations r ON r.id = x.reservation_id \
         WHERE x.stop_id = ANY($1) AND x.deleted_at IS NULL ORDER BY l.line_no, x.id",
    )
    .bind(&stop_ids)
    .bind(Utc::now().date_naive())
    .fetch_all(&mut *tx)
    .await?;
    for load in loads {
        if let Some(s) = stops.iter_mut().find(|s| s.row.id == load.parent_id) {
            s.row.loads.push(load.row);
        }
    }
    for (line, keg) in keg_tracking::loaded(tx, &stop_ids).await? {
        let mut loads = stops.iter_mut().flat_map(|s| &mut s.row.loads);
        if let Some(load) = loads.find(|l| l.id == line) {
            load.kegs.push(keg);
        }
    }
    for (stop, keg) in keg_tracking::collected(tx, &stop_ids).await? {
        if let Some(s) = stops.iter_mut().find(|s| s.row.id == stop) {
            s.row.collected.push(keg);
        }
    }
    let deliveries: Vec<Of<Delivery>> = sqlx::query_as(
        "SELECT stop_id AS parent_id, id, client_delivery_id, outcome, reason_code, reason_note, \
             receiver_name, signature_file_id, delivered_at, latitude, longitude, from_paper, \
             created_by FROM deliveries WHERE stop_id = ANY($1)",
    )
    .bind(&stop_ids)
    .fetch_all(&mut *tx)
    .await?;
    for d in deliveries {
        if let Some(s) = stops.iter_mut().find(|s| s.row.id == d.parent_id) {
            s.row.delivery = Some(d.row);
        }
    }
    let cargo = cargo_of(tx, &ids).await?;
    for trip in trips.iter_mut() {
        if let Some(c) = cargo.iter().find(|c| c.parent_id == trip.id) {
            trip.cargo = c.row.clone();
        }
        trip.warn();
    }
    for stop in stops {
        if let Some(t) = trips.iter_mut().find(|t| t.id == stop.parent_id) {
            t.stops.push(stop.row);
        }
    }
    Ok(())
}

/// The lines to load at the stops of trips that did not depart, with the lots to pick from.
async fn stop_lines(tx: &mut PgConnection, stops: &[Uuid]) -> ApiResult<Vec<Of<ShipmentStopLine>>> {
    let mut lines: Vec<Of<ShipmentStopLine>> = sqlx::query_as(
        "SELECT t.id AS parent_id, l.id AS order_line_id, l.product_id, p.name AS product_name, \
             l.quantity - l.delivered_quantity AS quantity, \
             coalesce((SELECT sum(x.quantity) FROM shipment_load_lines x WHERE x.stop_id = t.id \
                 AND x.order_line_id = l.id AND x.deleted_at IS NULL), 0)::int AS loaded_quantity \
         FROM shipment_stops t JOIN shipments s ON s.id = t.shipment_id \
         JOIN sales_order_lines l ON l.order_id = t.order_id AND l.deleted_at IS NULL \
         JOIN finished_products p ON p.id = l.product_id \
         WHERE t.id = ANY($1) AND s.status IN ('planned', 'loading') \
           AND l.quantity > l.delivered_quantity ORDER BY l.line_no",
    )
    .bind(stops)
    .fetch_all(&mut *tx)
    .await?;
    let ids: Vec<Uuid> = lines.iter().map(|l| l.row.order_line_id).collect();
    for (_, line, lot_id, lot_code, expires_on, quantity) in unpicked(tx, &ids).await? {
        if let Some(l) = lines.iter_mut().find(|l| l.row.order_line_id == line) {
            l.row.picks.push(ShipmentPick {
                lot_id,
                lot_code,
                expires_on,
                quantity,
            });
        }
    }
    Ok(lines)
}

/// Reservation, order line, lot, lot code, best-before date and packages.
type Held = (Uuid, Uuid, Uuid, String, Option<NaiveDate>, i32);

/// The stock that order lines hold and that is not in a vehicle.
async fn unpicked(tx: &mut PgConnection, lines: &[Uuid]) -> ApiResult<Vec<Held>> {
    Ok(sqlx::query_as(
        "SELECT r.id, r.order_line_id, r.lot_id, g.lot_code, g.expires_on, r.quantity \
         FROM sales_order_reservations r JOIN finished_goods_lots g ON g.id = r.lot_id \
         WHERE r.order_line_id = ANY($1) AND r.status = 'active' AND NOT EXISTS ( \
             SELECT 1 FROM shipment_load_lines x \
             WHERE x.reservation_id = r.id AND x.deleted_at IS NULL) \
         ORDER BY g.expires_on NULLS LAST, g.packaged_at, r.id",
    )
    .bind(lines)
    .fetch_all(tx)
    .await?)
}

async fn cargo_of(tx: &mut PgConnection, trips: &[Uuid]) -> ApiResult<Vec<Of<ShipmentCargo>>> {
    Ok(sqlx::query_as(
        "SELECT s.id AS parent_id, coalesce(sum(n.q), 0)::bigint AS packages, \
             coalesce(sum(n.q) FILTER (WHERE k.kind IN ('keg', 'cask')), 0)::bigint AS kegs, \
             coalesce(sum(n.q * k.volume_l), 0)::float8 AS volume_l, \
             coalesce(sum(n.q * p.gross_weight_kg), 0)::float8 AS weight_kg, \
             coalesce(bool_or(n.q > 0 AND p.gross_weight_kg IS NULL), false) AS weight_unknown \
         FROM shipments s \
         JOIN shipment_stops t ON t.shipment_id = s.id AND t.deleted_at IS NULL \
         JOIN sales_order_lines l ON l.order_id = t.order_id \
         JOIN finished_products p ON p.id = l.product_id \
         JOIN package_types k ON k.id = p.package_type_id \
         CROSS JOIN LATERAL (SELECT CASE \
             WHEN s.status IN ('planned', 'loading') AND l.deleted_at IS NOT NULL THEN 0 \
             WHEN s.status IN ('planned', 'loading') THEN l.quantity - l.delivered_quantity \
             ELSE coalesce((SELECT sum(x.quantity) FROM shipment_load_lines x \
                 WHERE x.stop_id = t.id AND x.order_line_id = l.id AND x.deleted_at IS NULL), 0) \
             END AS q) n \
         WHERE s.id = ANY($1) GROUP BY s.id",
    )
    .bind(trips)
    .fetch_all(tx)
    .await?)
}

impl Shipment {
    /// Compares the load with the capacity of the vehicle.
    fn warn(&mut self) {
        let c = &self.cargo;
        let kegs = self.capacity_kegs.map(i64::from);
        self.warnings = [
            (
                self.capacity_weight_kg.is_some_and(|max| c.weight_kg > max),
                "over_weight",
            ),
            (
                self.capacity_volume_l.is_some_and(|max| c.volume_l > max),
                "over_volume",
            ),
            (kegs.is_some_and(|max| c.kegs > max), "over_kegs"),
            (
                self.capacity_weight_kg.is_some() && c.weight_unknown,
                "weight_unknown",
            ),
        ]
        .into_iter()
        .filter(|(applies, _)| *applies)
        .map(|(_, code)| code.to_owned())
        .collect();
    }
}

async fn shipment(
    tx: &mut PgConnection,
    access: &Access,
    id: Uuid,
    lock: bool,
) -> ApiResult<Shipment> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{SELECT} AND s.id = $2{}",
        if lock { " FOR UPDATE OF s" } else { "" }
    ));
    let mut row: Shipment = sqlx::query_as(sql)
        .bind(access.driver)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    fill(tx, std::slice::from_mut(&mut row), access.rep).await?;
    Ok(row)
}

/// Raises the version of the trip, writes the audit entry and reads the answer.
async fn saved(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    access: &Access,
    before: &Shipment,
) -> ApiResult<Shipment> {
    sqlx::query("UPDATE shipments SET updated_by = $2 WHERE id = $1")
        .bind(before.id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let after = shipment(tx, access, before.id, false).await?;
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, before.id),
        ("shipment", PERSONAL),
        Some(&before.audit_value()),
        &after.audit_value(),
    )
    .await?;
    Ok(after)
}

fn ok(row: &Shipment) -> Response {
    concurrency::record_response(StatusCode::OK, row.version, row)
}

fn created(ws: Uuid, row: &Shipment) -> Response {
    created_response(
        &format!("/v1/workspaces/{ws}/trade/shipments/{}", row.id),
        row.version,
        row,
    )
}

// --- plan --------------------------------------------------------------------------------

fn check_shipment(body: &NewShipment) -> ApiResult<()> {
    let mut issues = Vec::new();
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.order_ids.len() > MAX_STOPS {
        issues.push(FieldIssue::new("/order_ids", "out_of_range"));
    }
    for (i, id) in body.order_ids.iter().take(MAX_STOPS).enumerate() {
        if body.order_ids[..i].contains(id) {
            issues.push(FieldIssue::new(format!("/order_ids/{i}"), "duplicate"));
        }
    }
    done(issues)
}

async fn check_vehicle(tx: &mut PgConnection, vehicle: Option<Uuid>) -> ApiResult<()> {
    let Some(vehicle) = vehicle else {
        return Ok(());
    };
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM vehicles WHERE id = $1 AND active AND deleted_at IS NULL)",
    )
    .bind(vehicle)
    .fetch_one(tx)
    .await?;
    if found {
        Ok(())
    } else {
        Err(issue("/vehicle_id", "reference_not_found"))
    }
}

async fn check_driver(tx: &mut PgConnection, driver: Option<Uuid>) -> ApiResult<()> {
    let Some(driver) = driver else { return Ok(()) };
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members \
         WHERE user_id = $1 AND status = 'active' AND deleted_at IS NULL)",
    )
    .bind(driver)
    .fetch_one(tx)
    .await?;
    if found {
        Ok(())
    } else {
        Err(issue("/driver_id", "reference_not_found"))
    }
}

type Orders = BTreeMap<Uuid, SalesOrder>;

/// Locks the orders in the order of their ids. An unknown order is missing in the result.
async fn lock_orders(
    tx: &mut PgConnection,
    ids: impl IntoIterator<Item = Uuid>,
) -> ApiResult<Orders> {
    let mut orders: BTreeMap<Uuid, Option<SalesOrder>> =
        ids.into_iter().map(|id| (id, None)).collect();
    for (id, row) in &mut orders {
        *row = match sales_orders::order(tx, None, *id, true).await {
            Ok(order) => Some(order),
            Err(e) if e.code() == ErrorCode::NotFound => None,
            Err(e) => return Err(e),
        };
    }
    Ok(orders
        .into_iter()
        .filter_map(|(id, row)| Some((id, row?)))
        .collect())
}

/// Checks that each new order can go on a trip. The orders are locked.
async fn check_orders(
    tx: &mut PgConnection,
    orders: &Orders,
    wanted: &[Uuid],
    current: &[ShipmentStop],
) -> ApiResult<()> {
    for (i, id) in wanted.iter().enumerate() {
        if current.iter().any(|s| s.order_id == *id) {
            continue;
        }
        let field = format!("/order_ids/{i}");
        let order = orders
            .get(id)
            .ok_or_else(|| issue(&field, "reference_not_found"))?;
        if !matches!(order.status.as_str(), "approved" | "partially_delivered") {
            return Err(conflict(&field, "order_not_ready"));
        }
        if sales_orders::on_shipment(tx, *id).await? {
            return Err(conflict(&field, "order_on_shipment"));
        }
    }
    Ok(())
}

/// The status of an order that is not on the way: what the deliveries say.
fn rest_status(order: &SalesOrder) -> &'static str {
    if order.lines.iter().all(|l| l.remaining_quantity == 0) {
        "delivered"
    } else if order.lines.iter().any(|l| l.delivered_quantity > 0) {
        "partially_delivered"
    } else {
        "approved"
    }
}

/// Changes the status of an order when it is another one.
async fn move_order(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    order: &SalesOrder,
    status: &str,
) -> ApiResult<()> {
    if order.status == status {
        return Ok(());
    }
    sales_orders::set_shipment_status(tx, ctx, order, status).await
}

/// Saves the stops of a trip: removes, adds and numbers them.
async fn set_stops(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    (trip, loading): (Uuid, bool),
    orders: &Orders,
    current: &[ShipmentStop],
    wanted: &[Uuid],
) -> ApiResult<()> {
    let user = ctx.identity.user_id;
    for stop in current.iter().filter(|s| !wanted.contains(&s.order_id)) {
        if !stop.loads.is_empty() {
            return Err(conflict("/order_ids", "stop_loaded"));
        }
        sqlx::query(
            "UPDATE shipment_stops SET open = false, seq = NULL, deleted_at = now(), \
                 updated_by = $2 WHERE id = $1",
        )
        .bind(stop.id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
        if let Some(order) = orders.get(&stop.order_id).filter(|_| loading) {
            move_order(tx, ctx, order, rest_status(order)).await?;
        }
    }
    for (order_id, seq) in wanted.iter().zip(1_i32..) {
        if let Some(stop) = current.iter().find(|s| s.order_id == *order_id) {
            sqlx::query("UPDATE shipment_stops SET seq = $2, updated_by = $3 WHERE id = $1")
                .bind(stop.id)
                .bind(seq)
                .bind(user)
                .execute(&mut *tx)
                .await
                .map_err(constraint_error)?;
            continue;
        }
        sqlx::query(
            "INSERT INTO shipment_stops (id, workspace_id, shipment_id, order_id, seq, \
                 created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)",
        )
        .bind(Uuid::now_v7())
        .bind(workspace(ctx)?)
        .bind(trip)
        .bind(order_id)
        .bind(seq)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
        if let Some(order) = orders.get(order_id).filter(|_| loading) {
            move_order(tx, ctx, order, "picking").await?;
        }
    }
    Ok(())
}

// --- stock -------------------------------------------------------------------------------

async fn lock_lots(tx: &mut PgConnection, lots: &[Uuid]) -> ApiResult<()> {
    sqlx::query("SELECT id FROM finished_goods_lots WHERE id = ANY($1) ORDER BY id FOR UPDATE")
        .bind(lots)
        .execute(tx)
        .await?;
    Ok(())
}

/// Moves packages of a load line out of its lot or back into it.
async fn move_goods(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    load: &ShipmentLoad,
    kind: &str,
    quantity: i32,
) -> ApiResult<()> {
    let ws = workspace(ctx)?;
    let before = finished_stock::lot(tx, load.lot_id, true).await?;
    sqlx::query(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity, \
             reference_kind, reference_id, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(load.lot_id)
    .bind(kind)
    .bind(quantity)
    .bind(REFERENCE)
    .bind(load.id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let after = finished_stock::lot(tx, load.lot_id, false).await?;
    audit(
        tx,
        ctx,
        ws,
        "finished_lot",
        load.lot_id,
        Some(&before),
        &after,
    )
    .await
}

/// Takes `need` packages of the order line out of its reservations, first from the lot that is
/// loaded. The new load line then holds them.
async fn swap_reservation(
    tx: &mut PgConnection,
    user: Uuid,
    (line, lot): (Uuid, Uuid),
    mut need: i32,
) -> ApiResult<()> {
    let mut held = unpicked(tx, &[line]).await?;
    held.reverse();
    held.sort_by_key(|h| h.2 != lot);
    for (id, .., quantity) in held {
        let take = need.min(quantity);
        if take == 0 {
            break;
        }
        let sql = if take == quantity {
            "UPDATE sales_order_reservations SET status = 'released', ended_at = now(), \
                 release_reason = 'picked', updated_by = $2 WHERE id = $1 AND $3 > 0"
        } else {
            "UPDATE sales_order_reservations SET quantity = quantity - $3, updated_by = $2 \
             WHERE id = $1"
        };
        sqlx::query(sql)
            .bind(id)
            .bind(user)
            .bind(take)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
        need -= take;
    }
    Ok(())
}

/// Puts packages of a lot into the vehicle for a stop. The trip and the order are locked.
async fn load_goods(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    trip: Uuid,
    stop: &ShipmentStop,
    body: &NewShipmentLoad,
) -> ApiResult<()> {
    let (ws, user) = (workspace(ctx)?, ctx.identity.user_id);
    let lines: Vec<Uuid> = stop.lines.iter().map(|l| l.order_line_id).collect();
    let mut lots: Vec<Uuid> = unpicked(tx, &lines).await?.iter().map(|h| h.2).collect();
    lots.push(body.lot_id);
    lock_lots(tx, &lots).await?;
    let lot = finished_stock::lot(tx, body.lot_id, false)
        .await
        .map_err(|e| {
            if e.code() == ErrorCode::NotFound {
                issue("/lot_id", "reference_not_found")
            } else {
                e
            }
        })?;
    let mut open: Vec<(Uuid, i32)> = stop
        .lines
        .iter()
        .filter(|l| Some(l.product_id) == lot.finished_product_id)
        .map(|l| (l.order_line_id, l.quantity - l.loaded_quantity))
        .collect();
    if open.is_empty() {
        return Err(conflict("/lot_id", "wrong_product"));
    }
    if lot.status != "sellable" {
        return Err(conflict("/lot_id", "lot_not_sellable"));
    }
    if lot.expires_on.is_some_and(|d| d < Utc::now().date_naive()) {
        return Err(conflict("/lot_id", "lot_expired"));
    }
    if body.quantity > open.iter().map(|(_, n)| n).sum() {
        return Err(conflict("/quantity", "more_than_ordered"));
    }
    let mut left = body.quantity;
    for (line, n) in &mut open {
        *n = left.min(*n);
        left -= *n;
        if *n > 0 {
            swap_reservation(tx, user, (*line, lot.id), *n).await?;
        }
    }
    let free: i64 = sqlx::query_scalar(
        "SELECT g.quantity - coalesce((SELECT sum(r.quantity) FROM sales_order_reservations r \
             WHERE r.lot_id = g.id AND r.status = 'active'), 0)::bigint \
         FROM finished_goods_lots g WHERE g.id = $1",
    )
    .bind(lot.id)
    .fetch_one(&mut *tx)
    .await?;
    if free < i64::from(body.quantity) {
        return Err(conflict("/quantity", "insufficient_stock"));
    }
    for (line, n) in open.into_iter().filter(|(_, n)| *n > 0) {
        let reservation = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO sales_order_reservations (id, workspace_id, order_line_id, lot_id, \
                 quantity, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)",
        )
        .bind(reservation)
        .bind(ws)
        .bind(line)
        .bind(lot.id)
        .bind(n)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
        sqlx::query(
            "INSERT INTO shipment_load_lines (id, workspace_id, shipment_id, stop_id, \
                 order_line_id, lot_id, reservation_id, quantity, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(trip)
        .bind(stop.id)
        .bind(line)
        .bind(lot.id)
        .bind(reservation)
        .bind(n)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

/// The goods leave the stock. The trip and its orders are locked.
async fn depart(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    access: &Access,
    before: &Shipment,
    orders: &Orders,
) -> ApiResult<()> {
    if before.vehicle_id.is_none() {
        return Err(conflict("/vehicle_id", "required"));
    }
    if before.driver_id.is_none() {
        return Err(conflict("/driver_id", "required"));
    }
    if before.stops.is_empty() {
        return Err(conflict("/stops", "no_stops"));
    }
    if let Some(i) = before.stops.iter().position(|s| s.loads.is_empty()) {
        return Err(conflict(&format!("/stops/{i}"), "stop_empty"));
    }
    for order in orders.values() {
        sales_orders::require_deliverable(tx, order).await?;
    }
    let lots: Vec<Uuid> = before
        .stops
        .iter()
        .flat_map(|s| s.loads.iter().map(|l| l.lot_id))
        .collect();
    lock_lots(tx, &lots).await?;
    // A lot can be blocked until its lock is ours, so read the load again.
    let now = shipment(tx, access, before.id, false).await?;
    for (i, stop) in now.stops.iter().enumerate() {
        if stop.loads.iter().any(|l| !l.can_ship) {
            return Err(conflict(&format!("/stops/{i}"), "load_cannot_ship"));
        }
    }
    sqlx::query(
        "UPDATE sales_order_reservations SET status = 'consumed', ended_at = now(), \
             updated_by = $2 WHERE status = 'active' AND id IN (SELECT reservation_id \
                 FROM shipment_load_lines WHERE shipment_id = $1 AND deleted_at IS NULL)",
    )
    .bind(before.id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    for load in now.stops.iter().flat_map(|s| &s.loads) {
        move_goods(tx, ctx, load, "ship", -load.quantity).await?;
    }
    keg_tracking::depart(tx, ctx, &now.stops).await?;
    for order in orders.values() {
        move_order(tx, ctx, order, "in_transit").await?;
    }
    Ok(())
}

/// Ends a trip that did not depart. The orders keep the stock that they hold.
async fn cancel(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &Shipment,
    orders: &Orders,
) -> ApiResult<()> {
    let user = ctx.identity.user_id;
    let kegs: Vec<&ShipmentKeg> = before
        .stops
        .iter()
        .flat_map(|s| s.loads.iter().flat_map(|l| &l.kegs))
        .collect();
    keg_tracking::take_out(tx, ctx, &kegs).await?;
    for sql in [
        "UPDATE shipment_load_lines SET deleted_at = now(), updated_by = $2 \
         WHERE shipment_id = $1 AND deleted_at IS NULL",
        "UPDATE shipment_stops SET open = false, updated_by = $2 WHERE shipment_id = $1 AND open",
    ] {
        sqlx::query(sql)
            .bind(before.id)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
    }
    for order in orders.values() {
        if matches!(order.status.as_str(), "picking" | "loaded") {
            move_order(tx, ctx, order, rest_status(order)).await?;
        }
    }
    Ok(())
}

/// Locks the order of a stop.
async fn lock_order(tx: &mut PgConnection, stop: &ShipmentStop) -> ApiResult<SalesOrder> {
    sales_orders::order(tx, None, stop.order_id, true).await
}

/// `loaded` when everything that is open is in the vehicle, else `picking`.
async fn show_loading(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    order: &SalesOrder,
    stop: Uuid,
) -> ApiResult<()> {
    let lines = stop_lines(tx, &[stop]).await?;
    let full = lines
        .iter()
        .all(|l| l.row.loaded_quantity == l.row.quantity);
    move_order(tx, ctx, order, if full { "loaded" } else { "picking" }).await
}

// --- delivery ----------------------------------------------------------------------------

/// The packages of each load line, in the order of `loads`. Every line is there one time.
fn counts(
    field: &str,
    loads: &[&ShipmentLoad],
    given: &[ShipmentCount],
) -> ApiResult<Vec<(Uuid, i32)>> {
    let mut issues = Vec::new();
    for (i, c) in given.iter().enumerate() {
        let load = loads.iter().find(|l| l.id == c.load_line_id);
        let twice = given[..i].iter().any(|o| o.load_line_id == c.load_line_id);
        match load {
            None => issues.push(FieldIssue::new(
                format!("{field}/{i}/load_line_id"),
                "reference_not_found",
            )),
            Some(_) if twice => issues.push(FieldIssue::new(
                format!("{field}/{i}/load_line_id"),
                "duplicate",
            )),
            Some(l) if !(0..=l.quantity - l.delivered_quantity).contains(&c.quantity) => issues
                .push(FieldIssue::new(
                    format!("{field}/{i}/quantity"),
                    "out_of_range",
                )),
            Some(_) => {}
        }
    }
    done(issues)?;
    loads
        .iter()
        .map(|l| {
            given
                .iter()
                .find(|c| c.load_line_id == l.id)
                .map(|c| (l.id, c.quantity))
                .ok_or_else(|| issue(field, "line_missing"))
        })
        .collect()
}

fn check_delivery(body: &NewDelivery, departed: Option<DateTime<Utc>>) -> ApiResult<()> {
    let mut issues = Vec::new();
    optional(
        &mut issues,
        "/reason_note",
        body.reason_note.as_deref(),
        500,
    );
    if let Some(name) = &body.receiver_name {
        text(&mut issues, "/receiver_name", name, 200);
    }
    if body.latitude.is_some() != body.longitude.is_some() {
        issues.push(FieldIssue::new("/longitude", "required"));
    }
    for (field, value, max) in [
        ("/latitude", body.latitude, 90.0),
        ("/longitude", body.longitude, 180.0),
    ] {
        if value.is_some_and(|v| !(-max..=max).contains(&v)) {
            issues.push(FieldIssue::new(field, "out_of_range"));
        }
    }
    // The clock of the device can be a little off.
    let slack = Duration::minutes(5);
    if body
        .delivered_at
        .is_some_and(|at| at > Utc::now() + slack || departed.is_some_and(|d| at < d - slack))
    {
        issues.push(FieldIssue::new("/delivered_at", "out_of_range"));
    }
    done(issues)
}

/// The signature is an uploaded file of this stop.
async fn check_signature(tx: &mut PgConnection, stop: Uuid, file: Option<Uuid>) -> ApiResult<()> {
    let Some(file) = file else { return Ok(()) };
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM attachments WHERE id = $1 AND record_kind = $2 \
             AND record_id = $3 AND uploaded_at IS NOT NULL AND deleted_at IS NULL)",
    )
    .bind(file)
    .bind(FILES)
    .bind(stop)
    .fetch_one(tx)
    .await?;
    if found {
        Ok(())
    } else {
        Err(issue("/signature_file_id", "reference_not_found"))
    }
}

/// Saves the delivery of a stop. The trip and the order are locked.
async fn deliver(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    stop: &ShipmentStop,
    order: &SalesOrder,
    body: &NewDelivery,
) -> ApiResult<()> {
    let user = ctx.identity.user_id;
    let loads: Vec<&ShipmentLoad> = stop.loads.iter().collect();
    let given = counts("/lines", &loads, &body.lines)?;
    let delivered: i64 = given.iter().map(|(_, n)| i64::from(*n)).sum();
    let loaded: i64 = loads.iter().map(|l| i64::from(l.quantity)).sum();
    let outcome = match delivered {
        0 => "refused",
        n if n == loaded => "delivered",
        _ => "partial",
    };
    let reason = body
        .reason_code
        .as_deref()
        .filter(|_| outcome != "delivered");
    if outcome != "delivered" && reason.is_none() {
        return Err(issue("/reason_code", "required"));
    }
    if outcome != "refused" && body.receiver_name.is_none() {
        return Err(issue("/receiver_name", "required"));
    }
    check_signature(tx, stop.id, body.signature_file_id).await?;
    let id = Uuid::now_v7();
    let at = body.delivered_at.unwrap_or_else(Utc::now);
    sqlx::query(
        "INSERT INTO deliveries (id, workspace_id, stop_id, client_delivery_id, outcome, \
             reason_code, reason_note, receiver_name, signature_file_id, delivered_at, latitude, \
             longitude, from_paper, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)",
    )
    .bind(id)
    .bind(workspace(ctx)?)
    .bind(stop.id)
    .bind(body.client_delivery_id)
    .bind(outcome)
    .bind(reason)
    .bind(&body.reason_note)
    .bind(body.receiver_name.as_deref().map(str::trim))
    .bind(body.signature_file_id)
    .bind(at)
    .bind(body.latitude)
    .bind(body.longitude)
    .bind(body.from_paper)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/client_delivery_id", "duplicate"),
        _ => constraint_error(e),
    })?;
    let handover = Handover {
        delivery: (id, at),
        customer: stop.customer_id,
        lines: loads
            .iter()
            .copied()
            .zip(given.iter().map(|(_, n)| *n))
            .collect(),
        kegs: &body.kegs,
        collected: &body.collected,
    };
    keg_tracking::deliver(tx, ctx, &handover).await?;
    if delivered == 0 {
        // The goods are still in the vehicle; the count at the end frees the order.
        return Ok(());
    }
    for ((load, quantity), row) in given.iter().zip(&loads) {
        for (sql, id) in [
            (
                "UPDATE shipment_load_lines SET delivered_quantity = $2, updated_by = $3 \
                 WHERE id = $1",
                *load,
            ),
            (
                "UPDATE sales_order_lines SET delivered_quantity = delivered_quantity + $2, \
                     updated_by = $3 WHERE id = $1",
                row.order_line_id,
            ),
        ] {
            sqlx::query(sql)
                .bind(id)
                .bind(quantity)
                .bind(user)
                .execute(&mut *tx)
                .await
                .map_err(constraint_error)?;
        }
    }
    let now = sales_orders::order(tx, None, order.id, false).await?;
    sales_orders::set_shipment_status(tx, ctx, order, rest_status(&now)).await
}

/// Whether the stored delivery has the same goods as the request.
fn same_delivery(stop: &ShipmentStop, body: &NewDelivery) -> bool {
    stop.loads.len() == body.lines.len()
        && stop.loads.iter().all(|l| {
            body.lines
                .iter()
                .any(|c| c.load_line_id == l.id && c.quantity == l.delivered_quantity)
        })
}

/// Whether another member can accept a difference.
async fn other_closer(tx: &mut PgConnection, user: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members m \
             CROSS JOIN LATERAL (SELECT array_agg(p.permission) AS all_of \
                 FROM role_assignments a JOIN roles r ON r.id = a.role_id \
                 JOIN role_permissions p ON p.role_id = r.id \
                 WHERE a.workspace_id = m.workspace_id AND a.member_id = m.id \
                   AND a.deleted_at IS NULL AND a.scope_kind IS NULL AND r.deleted_at IS NULL) g \
             WHERE m.user_id <> $1 AND m.status = 'active' AND m.deleted_at IS NULL \
               AND g.all_of @> $2 AND g.all_of && $3)",
    )
    .bind(user)
    .bind(vec![VIEW_PERMISSION, DELIVER_PERMISSION])
    .bind(vec![WAREHOUSE_PERMISSION, OFFICE_PERMISSION])
    .fetch_one(tx)
    .await?)
}

/// Counts the returned goods and closes the trip. The trip is locked.
async fn close(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &Shipment,
    body: &ShipmentClose,
) -> ApiResult<()> {
    let user = ctx.identity.user_id;
    if let Some(i) = before.stops.iter().position(|s| s.delivery.is_none()) {
        return Err(conflict(&format!("/stops/{i}"), "stop_open"));
    }
    let open: Vec<&ShipmentLoad> = before
        .stops
        .iter()
        .flat_map(|s| &s.loads)
        .filter(|l| l.delivered_quantity < l.quantity)
        .collect();
    let returned = counts("/returned", &open, &body.returned)?;
    let missing: i32 = open
        .iter()
        .zip(&returned)
        .map(|(l, (_, n))| l.quantity - l.delivered_quantity - n)
        .sum();
    let reason = if missing == 0 {
        None
    } else {
        let reason = reason_of(body.reason.as_ref())?;
        // The driver does not accept an own difference while another person can.
        if before.driver_id == Some(user) && other_closer(tx, user).await? {
            return Err(conflict("/reason", "own_shipment"));
        }
        Some(reason)
    };
    let orders = lock_orders(tx, before.stops.iter().map(|s| s.order_id)).await?;
    let lines: Vec<(&ShipmentLoad, i32)> = open
        .iter()
        .copied()
        .zip(returned.iter().map(|(_, n)| *n))
        .collect();
    let lots: Vec<Uuid> = open.iter().map(|l| l.lot_id).collect();
    lock_lots(tx, &lots).await?;
    for (load, (_, quantity)) in open.iter().zip(&returned).filter(|(_, (_, n))| *n > 0) {
        // The lot keeps its status, so the goods of a blocked lot stay off sale.
        move_goods(tx, ctx, load, "return", *quantity).await?;
        if finished_stock::lot(tx, load.lot_id, false).await?.status == "destroyed" {
            move_goods(tx, ctx, load, "destroy", -quantity).await?;
        }
        sqlx::query(
            "UPDATE shipment_load_lines SET returned_quantity = $2, updated_by = $3 WHERE id = $1",
        )
        .bind(load.id)
        .bind(quantity)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    keg_tracking::close_trip(tx, ctx, before, &lines, &body.missing_kegs, reason).await?;
    for order in orders.values() {
        move_order(tx, ctx, order, rest_status(order)).await?;
    }
    sqlx::query(
        "UPDATE shipment_stops SET open = false, updated_by = $2 WHERE shipment_id = $1 AND open",
    )
    .bind(before.id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    sqlx::query(
        "UPDATE shipments SET status = 'closed', closed_at = now(), closed_by = $2, \
             difference = $3, difference_reason = $4 WHERE id = $1",
    )
    .bind(before.id)
    .bind(user)
    .bind(missing)
    .bind(reason)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

// --- vehicles ----------------------------------------------------------------------------

const VEHICLE_SELECT: &str = "SELECT id, plate, name, \
     capacity_weight_kg::float8 AS capacity_weight_kg, \
     capacity_volume_l::float8 AS capacity_volume_l, capacity_kegs, active, notes, version \
     FROM vehicles WHERE deleted_at IS NULL";

fn check_vehicle_card(body: &NewVehicle) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/plate", &body.plate, 20);
    optional(&mut issues, "/name", body.name.as_deref(), 200);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    for (field, value) in [
        ("/capacity_weight_kg", body.capacity_weight_kg),
        ("/capacity_volume_l", body.capacity_volume_l),
    ] {
        if value.is_some_and(|v| !(0.001..=100_000.0).contains(&v)) {
            issues.push(FieldIssue::new(field, "out_of_range"));
        }
    }
    if body
        .capacity_kegs
        .is_some_and(|n| !(1..=10_000).contains(&n))
    {
        issues.push(FieldIssue::new("/capacity_kegs", "out_of_range"));
    }
    done(issues)
}

async fn vehicle(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<Vehicle> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{VEHICLE_SELECT} AND id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

/// Writes a new card or changes the one with this id.
async fn save_vehicle(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    before: Option<&Vehicle>,
    body: &NewVehicle,
) -> ApiResult<Vehicle> {
    let ws = workspace(ctx)?;
    let sql = if before.is_some() {
        "UPDATE vehicles SET plate = $3, name = $4, capacity_weight_kg = $5::float8, \
             capacity_volume_l = $6::float8, capacity_kegs = $7, active = $8, notes = $9, \
             updated_by = $10 WHERE id = $1 AND workspace_id = $2"
    } else {
        "INSERT INTO vehicles (id, workspace_id, plate, name, capacity_weight_kg, \
             capacity_volume_l, capacity_kegs, active, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5::float8, $6::float8, $7, $8, $9, $10, $10)"
    };
    sqlx::query(sql)
        .bind(id)
        .bind(ws)
        .bind(body.plate.trim())
        .bind(&body.name)
        .bind(body.capacity_weight_kg)
        .bind(body.capacity_volume_l)
        .bind(body.capacity_kegs)
        .bind(body.active)
        .bind(&body.notes)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| match sqlstate(&e).as_deref() {
            Some("23505") => conflict("/plate", "duplicate"),
            _ => constraint_error(e),
        })?;
    let row = vehicle(tx, id, false).await?;
    audit(tx, ctx, ws, "vehicle", id, before, &row).await?;
    Ok(row)
}

// --- examples ----------------------------------------------------------------------------

fn vehicle_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "plate": "34 ABC 123", "name": "Van",
        "capacity_weight_kg": 900.0, "capacity_volume_l": null, "capacity_kegs": 20,
        "active": true, "notes": null, "version": 1
    })
}

fn waiting_example() -> Value {
    json!({
        "order_id": "0192f1c07a3b7000800000000000000b", "order_number": "SS-2027-00001",
        "status": "approved", "customer_id": "0192f1c07a3b7000800000000000000c",
        "customer_name": "The Example", "delivery_point_name": "Main bar", "city": "Leeds",
        "district": null, "requested_date": "2027-01-12", "packages": 10, "reserved": 10,
        "volume_l": 300.0, "weight_kg": 400.0
    })
}

fn shipment_example() -> Value {
    let mut trip = json!({
        "id": "0192f1c07a3b7000800000000000000d", "number": "SVK-2027-00001",
        "status": "closed", "planned_on": "2027-01-12",
        "vehicle_id": "0192f1c07a3b7000800000000000000a", "vehicle_plate": "34 ABC 123",
        "driver_id": "0192f1c07a3b7000800000000000000e",
        "departed_at": "2027-01-12T08:00:00Z", "returned_at": "2027-01-12T15:00:00Z",
        "closed_at": "2027-01-12T15:30:00Z", "closed_by": "0192f1c07a3b7000800000000000000f",
        "difference": 0, "difference_reason": null, "cancel_reason": null, "notes": null,
        "version": 9, "warnings": [],
        "cargo": {"packages": 10, "kegs": 10, "volume_l": 300.0, "weight_kg": 400.0,
                  "weight_unknown": false}
    });
    let mut stop = json!({
        "id": "0192f1c07a3b70008000000000000010", "seq": 1,
        "order_id": "0192f1c07a3b7000800000000000000b", "order_number": "SS-2027-00001",
        "requested_date": "2027-01-12", "customer_id": "0192f1c07a3b7000800000000000000c",
        "customer_name": "The Example", "delivery_point_name": "Main bar",
        "address": "1 Example Street", "city": "Leeds", "district": null, "latitude": null,
        "longitude": null, "window_from": "09:00", "window_to": "12:00", "entry_note": null,
        "contact_name": "A. Manager", "contact_phone": null, "lines": []
    });
    stop["loads"] = json!([{
        "id": "0192f1c07a3b70008000000000000011",
        "order_line_id": "0192f1c07a3b70008000000000000012",
        "product_id": "0192f1c07a3b70008000000000000013", "product_name": "House IPA 30 l keg",
        "lot_id": "0192f1c07a3b70008000000000000014", "lot_code": "IPA-2701",
        "expires_on": "2027-05-01", "quantity": 10, "delivered_quantity": 8,
        "returned_quantity": 2, "can_ship": true,
        "kegs": [{"id": "0192f1c07a3b70008000000000000017",
                  "container_id": "0192f1c07a3b7000800000000000001a",
                  "serial_number": "KEG-0001", "status": "delivered"}]
    }]);
    stop["collected"] = json!([{"container_id": "0192f1c07a3b7000800000000000001b",
        "serial_number": "KEG-0002", "condition": "good"}]);
    stop["delivery"] = json!({
        "id": "0192f1c07a3b70008000000000000015",
        "client_delivery_id": "0192f1c07a3b70008000000000000016", "outcome": "partial",
        "reason_code": "refused", "reason_note": null, "receiver_name": "A. Manager",
        "signature_file_id": null, "delivered_at": "2027-01-12T10:15:00Z", "latitude": null,
        "longitude": null, "from_paper": false,
        "created_by": "0192f1c07a3b7000800000000000000e"
    });
    trip["stops"] = json!([stop]);
    trip
}

// --- endpoints ---------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/vehicles",
    tag = "trade",
    operation_id = "vehicle_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "All vehicles by plate, the inactive ones last",
        body = [Vehicle], example = json!([vehicle_example()])))
)]
pub async fn vehicle_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Vec<Vehicle>>> {
    Access::of(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "{VEHICLE_SELECT} ORDER BY active DESC, lower(plate) LIMIT 500"
    ));
    let mut rows: Vec<Vehicle> = sqlx::query_as(sql).fetch_all(&mut *tx).await?;
    if !ctx.has_permission(DELIVER_PERMISSION) {
        for v in &mut rows {
            v.notes = None;
        }
    }
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/vehicles",
    tag = "trade",
    operation_id = "vehicle_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewVehicle,
    responses((status = 201, description = "The vehicle", body = Vehicle,
        example = json!(vehicle_example())))
)]
pub async fn vehicle_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewVehicle>,
) -> ApiResult<Response> {
    Access::full(&ctx)?;
    let ws = workspace(&ctx)?;
    check_vehicle_card(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = save_vehicle(&mut tx, &ctx, Uuid::now_v7(), None, &body).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/vehicles/{}", row.id),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/vehicles/{id}",
    tag = "trade",
    operation_id = "vehicle_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Vehicle")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed vehicle", body = Vehicle,
        example = json!(vehicle_example())))
)]
pub async fn vehicle_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    const CARD: &[&str] = &[
        "plate",
        "name",
        "capacity_weight_kg",
        "capacity_volume_l",
        "capacity_kegs",
        "active",
        "notes",
    ];
    Access::full(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = vehicle(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewVehicle = patched(&before, CARD, &patch)?;
    check_vehicle_card(&body)?;
    let row = save_vehicle(&mut tx, &ctx, id, Some(&before), &body).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/shippable-orders",
    tag = "trade",
    operation_id = "shippableorder_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), ShippableFilter),
    responses((status = 200, description = "Up to 500 orders with open packages that are on no \
        open trip, by wanted day and place", body = [ShippableOrder],
        example = json!([waiting_example()])))
)]
pub async fn shippableorder_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<ShippableFilter>,
) -> ApiResult<Json<Vec<ShippableOrder>>> {
    Access::full(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let rows = sqlx::query_as(
        "SELECT * FROM (SELECT o.id AS order_id, o.order_number, o.status, o.customer_id, \
             coalesce(c.trade_name, c.legal_name) AS customer_name, \
             d.name AS delivery_point_name, \
             CASE WHEN d.id IS NULL THEN c.city ELSE d.city END AS city, d.district, \
             o.requested_date, n.packages, n.reserved, n.volume_l, n.weight_kg \
         FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
         LEFT JOIN customer_delivery_points d ON d.id = o.delivery_point_id \
         CROSS JOIN LATERAL (SELECT \
                 coalesce(sum(l.quantity - l.delivered_quantity), 0)::bigint AS packages, \
                 coalesce(sum((SELECT sum(r.quantity) FROM sales_order_reservations r \
                     WHERE r.order_line_id = l.id AND r.status = 'active')), 0)::bigint AS reserved, \
                 coalesce(sum((l.quantity - l.delivered_quantity) * k.volume_l), 0)::float8 \
                     AS volume_l, \
                 coalesce(sum((l.quantity - l.delivered_quantity) * p.gross_weight_kg), 0)::float8 \
                     AS weight_kg \
             FROM sales_order_lines l JOIN finished_products p ON p.id = l.product_id \
             JOIN package_types k ON k.id = p.package_type_id \
             WHERE l.order_id = o.id AND l.deleted_at IS NULL) n \
         WHERE o.deleted_at IS NULL AND o.status IN ('approved', 'partially_delivered') \
           AND NOT EXISTS (SELECT 1 FROM shipment_stops t WHERE t.order_id = o.id AND t.open)) w \
         WHERE ($1::date IS NULL OR w.requested_date IS NULL OR w.requested_date <= $1) \
           AND ($2::text IS NULL OR lower(w.city) = lower($2)) \
         ORDER BY w.requested_date NULLS LAST, w.city, w.district, w.order_id LIMIT 500",
    )
    .bind(filter.requested_until)
    .bind(filter.city.as_deref().map(str::trim))
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(rows))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/shipments",
    tag = "trade",
    operation_id = "shipment_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ShipmentFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of trips. A driver gets only the own trips",
        body = Page<Shipment>,
        example = json!({"items": [shipment_example()], "next_cursor": null})))
)]
pub async fn shipment_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ShipmentFilter>,
) -> ApiResult<Json<Page<Shipment>>> {
    let access = Access::of(&ctx)?;
    one_of("status", filter.status.as_deref(), STATUSES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{SELECT} AND ($2::text IS NULL OR s.status = $2) \
           AND ($3::uuid IS NULL OR s.driver_id = $3) \
           AND ($4::date IS NULL OR s.planned_on >= $4) \
           AND ($5::date IS NULL OR s.planned_on <= $5) \
           AND ($6::uuid IS NULL OR s.id {cmp} $6) ORDER BY s.id {dir} LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<Shipment> = sqlx::query_as(sql)
        .bind(access.driver)
        .bind(filter.status.as_deref())
        .bind(filter.driver_id)
        .bind(filter.planned_from)
        .bind(filter.planned_until)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    fill(&mut tx, &mut rows, access.rep).await?;
    if !access.personal(&ctx) {
        rows.iter_mut().for_each(Shipment::hide_personal);
    }
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/shipments",
    tag = "trade",
    operation_id = "shipment_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewShipment,
    responses((status = 201, description = "The planned trip", body = Shipment,
        example = json!(shipment_example())))
)]
pub async fn shipment_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewShipment>,
) -> ApiResult<Response> {
    let access = Access::full(&ctx)?;
    let ws = workspace(&ctx)?;
    check_shipment(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_vehicle(&mut tx, body.vehicle_id).await?;
    check_driver(&mut tx, body.driver_id).await?;
    // The orders before the number: every trip then takes its locks in the same order.
    let orders = lock_orders(&mut tx, body.order_ids.iter().copied()).await?;
    check_orders(&mut tx, &orders, &body.order_ids, &[]).await?;
    let id = Uuid::now_v7();
    let today = Utc::now().date_naive();
    let number = next_number(&mut tx, ws, ("shipment", "SVK"), today).await?;
    sqlx::query(
        "INSERT INTO shipments (id, workspace_id, number, planned_on, vehicle_id, driver_id, \
             notes, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(number)
    .bind(body.planned_on)
    .bind(body.vehicle_id)
    .bind(body.driver_id)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_stops(&mut tx, &ctx, (id, false), &orders, &[], &body.order_ids).await?;
    let row = shipment(&mut tx, &access, id, false).await?;
    let kind = ("shipment", PERSONAL);
    audit_masked(&mut tx, &ctx, (ws, id), kind, None, &row.audit_value()).await?;
    tx.commit().await?;
    Ok(created(ws, &row))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}",
    tag = "trade",
    operation_id = "shipment_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")
    ),
    responses((status = 200, description = "The trip. The lots to pick can change while the \
        version stays the same, so the answer is always complete", body = Shipment,
        example = json!(shipment_example())))
)]
pub async fn shipment_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    let access = Access::of(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mut row = shipment(&mut tx, &access, id, false).await?;
    if !access.personal(&ctx) {
        row.hide_personal();
    }
    Ok(ok(&row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}",
    tag = "trade",
    operation_id = "shipment_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed trip, before its departure. `order_ids` \
        replaces the stops and their order", body = Shipment, example = json!(shipment_example())))
)]
pub async fn shipment_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    let access = Access::full(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    // The list of the stops is replaced, so a stale copy must not win.
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if !matches!(before.status.as_str(), "planned" | "loading") {
        return Err(conflict("/status", "not_editable"));
    }
    let current: Vec<Uuid> = before.stops.iter().map(|s| s.order_id).collect();
    let mut old = json!(before);
    old["order_ids"] = json!(current);
    let body: NewShipment = patched(&old, FIELDS, &patch)?;
    check_shipment(&body)?;
    if body.vehicle_id != before.vehicle_id {
        check_vehicle(&mut tx, body.vehicle_id).await?;
    }
    if body.driver_id != before.driver_id {
        check_driver(&mut tx, body.driver_id).await?;
    }
    if body.order_ids != current {
        let all = body.order_ids.iter().chain(&current).copied();
        let orders = lock_orders(&mut tx, all).await?;
        check_orders(&mut tx, &orders, &body.order_ids, &before.stops).await?;
        let trip = (id, before.status == "loading");
        set_stops(&mut tx, &ctx, trip, &orders, &before.stops, &body.order_ids).await?;
    }
    sqlx::query(
        "UPDATE shipments SET planned_on = $2, vehicle_id = $3, driver_id = $4, notes = $5 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(body.planned_on)
    .bind(body.vehicle_id)
    .bind(body.driver_id)
    .bind(&body.notes)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(ok(&row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/status",
    tag = "trade",
    operation_id = "shipment_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")
    ),
    request_body = ShipmentStep,
    responses((status = 200, description = "The trip after the step. `depart` takes the loaded \
        packages out of the stock; every stop needs a load", body = Shipment,
        example = json!(shipment_example())))
)]
pub async fn shipment_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ShipmentStep>,
) -> ApiResult<Response> {
    one_of(
        "/action",
        Some(&body.action),
        &["load", "depart", "return", "cancel"],
    )?;
    let access = if body.action == "cancel" {
        Access::full(&ctx)?
    } else {
        Access::work(&ctx)?
    };
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let allowed = match body.action.as_str() {
        "load" => before.status == "planned",
        "depart" => before.status == "loading",
        "return" => before.status == "in_transit",
        _ => matches!(before.status.as_str(), "planned" | "loading"),
    };
    if !allowed {
        return Err(conflict("/action", "not_allowed_in_status"));
    }
    let mut reason = None;
    let orders = if body.action == "return" {
        Orders::new()
    } else {
        lock_orders(&mut tx, before.stops.iter().map(|s| s.order_id)).await?
    };
    let sql = match body.action.as_str() {
        "load" => {
            for order in orders.values() {
                move_order(&mut tx, &ctx, order, "picking").await?;
            }
            "UPDATE shipments SET status = 'loading' WHERE id = $1 AND $2::text IS NULL"
        }
        "depart" => {
            depart(&mut tx, &ctx, &access, &before, &orders).await?;
            "UPDATE shipments SET status = 'in_transit', departed_at = now() \
             WHERE id = $1 AND $2::text IS NULL"
        }
        "return" => {
            "UPDATE shipments SET status = 'returned', returned_at = now() \
             WHERE id = $1 AND $2::text IS NULL"
        }
        _ => {
            reason = Some(reason_of(body.reason.as_ref())?);
            cancel(&mut tx, &ctx, &before, &orders).await?;
            "UPDATE shipments SET status = 'cancelled', cancel_reason = $2 WHERE id = $1"
        }
    };
    sqlx::query(sql)
        .bind(id)
        .bind(reason)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(ok(&row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/stops/{stop_id}/loads",
    tag = "trade",
    operation_id = "shipment_load",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("stop_id" = Uuid, Path, description = "Stop")
    ),
    request_body = NewShipmentLoad,
    responses((status = 201, description = "The trip with the loaded packages. A lot of another \
        product, a blocked or expired lot and more than the order needs are refused",
        body = Shipment, example = json!(shipment_example())))
)]
pub async fn shipment_load(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, stop_id)): Path<(Uuid, Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewShipmentLoad>,
) -> ApiResult<Response> {
    let access = Access::work(&ctx)?;
    if body.quantity < 1 {
        return Err(issue("/quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    let stop = before.stop(stop_id)?;
    before.require_status("loading")?;
    let order = lock_order(&mut tx, stop).await?;
    load_goods(&mut tx, &ctx, id, stop, &body).await?;
    show_loading(&mut tx, &ctx, &order, stop_id).await?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(created(workspace(&ctx)?, &row))
}

#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/loads/{load_id}",
    tag = "trade",
    operation_id = "shipment_unload",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("load_id" = Uuid, Path, description = "Load line")
    ),
    responses((status = 200, description = "The trip without the load line. The order still \
        holds the packages", body = Shipment, example = json!(shipment_example())))
)]
pub async fn shipment_unload(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, load_id)): Path<(Uuid, Uuid, Uuid)>,
) -> ApiResult<Response> {
    let access = Access::work(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    let stop = before
        .stops
        .iter()
        .find(|s| s.loads.iter().any(|l| l.id == load_id))
        .ok_or_else(not_found)?;
    before.require_status("loading")?;
    let order = lock_order(&mut tx, stop).await?;
    let kegs: Vec<&ShipmentKeg> = stop
        .loads
        .iter()
        .filter(|l| l.id == load_id)
        .flat_map(|l| &l.kegs)
        .collect();
    keg_tracking::take_out(&mut tx, &ctx, &kegs).await?;
    sqlx::query("UPDATE shipment_load_lines SET deleted_at = now(), updated_by = $2 WHERE id = $1")
        .bind(load_id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    show_loading(&mut tx, &ctx, &order, stop.id).await?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(ok(&row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/stops/{stop_id}/kegs",
    tag = "trade",
    operation_id = "shipment_keg_scan",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("stop_id" = Uuid, Path, description = "Stop")
    ),
    request_body = KegRef,
    responses(
        (status = 201, description = "The trip with the keg on the load line of its lot. A keg of \
            another product or lot, an empty keg and more kegs than packages are refused",
            body = Shipment, example = json!(shipment_example())),
        (status = 200, description = "The keg was already on this stop; nothing changed",
            body = Shipment, example = json!(shipment_example()))
    )
)]
pub async fn shipment_keg_scan(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, stop_id)): Path<(Uuid, Uuid, Uuid)>,
    ApiJson(body): ApiJson<KegRef>,
) -> ApiResult<Response> {
    let access = Access::work(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    let stop = before.stop(stop_id)?;
    before.require_status("loading")?;
    if !keg_tracking::scan(&mut tx, &ctx, stop, &body).await? {
        return Ok(ok(&before));
    }
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(created(workspace(&ctx)?, &row))
}

#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/kegs/{container_id}",
    tag = "trade",
    operation_id = "shipment_keg_remove",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("container_id" = Uuid, Path, description = "Keg")
    ),
    responses((status = 200, description = "The trip without the keg. The load line keeps its \
        packages", body = Shipment, example = json!(shipment_example())))
)]
pub async fn shipment_keg_remove(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, container_id)): Path<(Uuid, Uuid, Uuid)>,
) -> ApiResult<Response> {
    let access = Access::work(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    let keg = before
        .stops
        .iter()
        .flat_map(|s| s.loads.iter().flat_map(|l| &l.kegs))
        .find(|k| k.container_id == container_id)
        .ok_or_else(not_found)?;
    before.require_status("loading")?;
    keg_tracking::take_out(&mut tx, &ctx, &[keg]).await?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(ok(&row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/stops/{stop_id}/delivery",
    tag = "trade",
    operation_id = "shipment_deliver",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("stop_id" = Uuid, Path, description = "Stop")
    ),
    request_body = NewDelivery,
    responses(
        (status = 201, description = "The trip with the delivery", body = Shipment,
            example = json!(shipment_example())),
        (status = 200, description = "The delivery with this `client_delivery_id` was already \
            saved; nothing changed", body = Shipment, example = json!(shipment_example()))
    )
)]
pub async fn shipment_deliver(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, stop_id)): Path<(Uuid, Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewDelivery>,
) -> ApiResult<Response> {
    let access = Access::work(&ctx)?;
    one_of("/reason_code", body.reason_code.as_deref(), REASONS)?;
    if body.from_paper && !access.full {
        return Err(issue("/from_paper", "not_allowed"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    let stop = before.stop(stop_id)?;
    if let Some(stored) = &stop.delivery {
        if stored.client_delivery_id == body.client_delivery_id
            && same_delivery(stop, &body)
            && keg_tracking::same_kegs(&mut tx, stop, &body.kegs, &body.collected).await?
        {
            return Ok(ok(&before));
        }
        return Err(conflict("/client_delivery_id", "already_delivered"));
    }
    let allowed = match before.status.as_str() {
        "in_transit" => true,
        "returned" => body.from_paper,
        _ => false,
    };
    if !allowed {
        return Err(conflict("/status", "not_allowed_in_status"));
    }
    check_delivery(&body, before.departed_at)?;
    let order = lock_order(&mut tx, stop).await?;
    deliver(&mut tx, &ctx, stop, &order, &body).await?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(created(workspace(&ctx)?, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/shipments/{id}/close",
    tag = "trade",
    operation_id = "shipment_close",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")
    ),
    request_body = ShipmentClose,
    responses((status = 200, description = "The closed trip. The returned packages are in their \
        lots again. Loaded is delivered + returned, or the difference has a reason",
        body = Shipment, example = json!(shipment_example())))
)]
pub async fn shipment_close(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ShipmentClose>,
) -> ApiResult<Response> {
    let access = Access::full(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = shipment(&mut tx, &access, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    before.require_status("returned")?;
    close(&mut tx, &ctx, &before, &body).await?;
    let row = saved(&mut tx, &ctx, &access, &before).await?;
    tx.commit().await?;
    Ok(ok(&row))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/vehicles"), post(vehicle_create))
            .route(&format!("{WS}/shipments"), post(shipment_create))
            .route(
                &format!("{WS}/shipments/{{id}}/stops/{{stop_id}}/loads"),
                post(shipment_load),
            )
            .route(
                &format!("{WS}/shipments/{{id}}/stops/{{stop_id}}/kegs"),
                post(shipment_keg_scan),
            )
            .route(
                &format!("{WS}/shipments/{{id}}/stops/{{stop_id}}/delivery"),
                post(shipment_deliver),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/vehicles"), get(vehicle_list))
        .route(&format!("{WS}/vehicles/{{id}}"), patch(vehicle_update))
        .route(&format!("{WS}/shippable-orders"), get(shippableorder_list))
        .route(&format!("{WS}/shipments"), get(shipment_list))
        .route(
            &format!("{WS}/shipments/{{id}}"),
            get(shipment_get).patch(shipment_update),
        )
        .route(
            &format!("{WS}/shipments/{{id}}/status"),
            post(shipment_status),
        )
        .route(
            &format!("{WS}/shipments/{{id}}/loads/{{load_id}}"),
            delete(shipment_unload),
        )
        .route(
            &format!("{WS}/shipments/{{id}}/kegs/{{container_id}}"),
            delete(shipment_keg_remove),
        )
        .route(
            &format!("{WS}/shipments/{{id}}/close"),
            post(shipment_close),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP, UPDATE};

    const VIEW: Option<&str> = Some(super::VIEW_PERMISSION);
    const DELIVER: Option<&str> = Some(super::DELIVER_PERMISSION);
    const STRICT: Option<Concurrency> = Some(Concurrency::Optimistic);
    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("vehicle_list", VIEW, None, READ),
        file_op("vehicle_create", DELIVER, None, CREATE),
        file_op("vehicle_update", DELIVER, LWW, UPDATE),
        file_op("shippableorder_list", DELIVER, None, READ),
        file_op("shipment_list", VIEW, None, READ),
        file_op("shipment_create", DELIVER, None, CREATE),
        file_op("shipment_get", VIEW, None, READ),
        file_op("shipment_update", DELIVER, STRICT, STEP),
        file_op("shipment_status", DELIVER, STRICT, STEP),
        file_op("shipment_load", DELIVER, None, CREATE),
        file_op("shipment_unload", DELIVER, None, UPDATE),
        file_op("shipment_keg_scan", DELIVER, None, CREATE),
        file_op("shipment_keg_remove", DELIVER, None, UPDATE),
        file_op("shipment_deliver", DELIVER, None, CREATE),
        file_op("shipment_close", DELIVER, STRICT, STEP),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        vehicle_list,
        vehicle_create,
        vehicle_update,
        shippableorder_list,
        shipment_list,
        shipment_create,
        shipment_get,
        shipment_update,
        shipment_status,
        shipment_load,
        shipment_unload,
        shipment_keg_scan,
        shipment_keg_remove,
        shipment_deliver,
        shipment_close
    ),
    components(schemas(
        Vehicle,
        NewVehicle,
        ShippableOrder,
        Shipment,
        ShipmentStop,
        ShipmentStopLine,
        ShipmentPick,
        ShipmentLoad,
        ShipmentKeg,
        StopReturn,
        KegRef,
        KegReturn,
        ShipmentCargo,
        Delivery,
        NewShipment,
        ShipmentStep,
        NewShipmentLoad,
        ShipmentCount,
        NewDelivery,
        ShipmentClose
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "shipments",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
