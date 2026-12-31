//! Shipments and delivery: stage 8 of the purchasing and sales-distribution plan (migration
//! 0302). Vehicles, trips `SVK-YYYY-NNNNN`, stops, loading, delivery and the end of the trip.
//!
//! State: `planned` > `loading` > `in_transit` > `completed`, or `cancelled` before departure.
//! `depart` is the end of loading: it names every load line with its loaded quantity, so a trip
//! cannot leave with loading unfinished. It takes the goods from the finished goods ledger
//! (FEFO over the sellable lots of the lot code). `close` needs
//! `loaded = delivered + returned`; a shortage needs a reason from a planner.
//!
//! The schema has no column for the customer of a stop or for the order line of a delivery.
//! Both are kept as one machine tag in `notes` ([`CUSTOMER_TAG`], [`ORDER_LINE_TAG`]).
//!
//! The helpers at the top (workspace check, audit row, error mapping, paging) serve the other
//! trade modules too.

use axum::{
    Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{delete, get, patch, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    ApiError, ApiResult, AppState, RequestContext, authenticated,
    authz::Permission,
    concurrency::{self, Concurrency},
    error::{ApiJson, ApiQuery, ErrorCode, FieldIssue, MergePatch},
    idempotent,
    keg_tracking::{self, DepositOverride},
    pagination::{Cursor, ListParams, Page, SortSpec},
};

/// Prefix of the customer tag in `shipment_stops.notes`.
pub const CUSTOMER_TAG: &str = "customer:";
/// Prefix of the order line tag in `deliveries.notes`.
pub const ORDER_LINE_TAG: &str = "order_line:";

// --- shared helpers of the trade modules --------------------------------------------------

/// The workspace of the path must be the workspace of the caller.
pub(crate) fn ensure_ws(ctx: &RequestContext, ws: Uuid) -> ApiResult<()> {
    if ctx.workspace_id == Some(ws) {
        Ok(())
    } else {
        Err(not_found())
    }
}

/// Requires one of the permissions.
pub(crate) fn require_any(ctx: &RequestContext, permissions: &[Permission]) -> ApiResult<()> {
    if permissions.iter().any(|p| ctx.has_permission(p.as_str())) {
        Ok(())
    } else {
        Err(forbidden())
    }
}

pub(crate) fn forbidden() -> ApiError {
    ApiError::new(ErrorCode::Forbidden)
}

pub(crate) fn not_found() -> ApiError {
    ApiError::new(ErrorCode::NotFound)
}

/// `422` for one field.
pub(crate) fn issue(field: &str, code: &str) -> ApiError {
    ApiError::validation(vec![FieldIssue::new(field, code)])
}

/// `409` for one field.
pub(crate) fn conflict(field: &str, code: &str) -> ApiError {
    ApiError::new(ErrorCode::Conflict).with_errors(vec![FieldIssue::new(field, code)])
}

/// Maps a constraint violation onto a problem answer.
pub(crate) fn db_error(e: sqlx::Error) -> ApiError {
    let state = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::code)
        .map(std::borrow::Cow::into_owned);
    match state.as_deref() {
        Some("23505") => conflict("/", "already_exists"),
        Some("23000") => conflict("/", "rule_violated"),
        Some("23514" | "22003" | "22P02" | "22001") => issue("/", "constraint_violated"),
        Some("23503") => issue("/", "reference_not_found"),
        _ => e.into(),
    }
}

/// Trimmed text of 1..=`max` characters.
pub(crate) fn text(field: &str, value: &str, max: usize) -> ApiResult<String> {
    let value = value.trim();
    if value.is_empty() {
        Err(issue(field, "required"))
    } else if value.chars().count() > max {
        Err(issue(field, "too_long"))
    } else {
        Ok(value.to_owned())
    }
}

/// Optional trimmed text; empty is absent.
pub(crate) fn optional(field: &str, value: Option<&str>, max: usize) -> ApiResult<Option<String>> {
    match value.map(str::trim).filter(|v| !v.is_empty()) {
        None => Ok(None),
        Some(v) => text(field, v, max).map(Some),
    }
}

/// One audit row inside the caller's transaction. `value` holds ids, numbers and states only.
pub(crate) async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    event: AuditEvent,
    kind: &str,
    id: Uuid,
    value: Value,
) -> ApiResult<()> {
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: kind.to_owned(),
            record_id: Some(id),
            previous_value: None,
            new_value: Some(value),
            reason: None,
        },
    )
    .await?;
    Ok(())
}

/// The next number of a document counter of this year.
pub(crate) async fn next_number(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    doc_type: &str,
    prefix: &str,
) -> ApiResult<String> {
    let (year, number): (i32, i32) = sqlx::query_as(
        "INSERT INTO document_number_counters \
             (id, workspace_id, doc_type, period_year, last_number, created_by, updated_by) \
         VALUES ($1, $2, $3, extract(year FROM now() AT TIME ZONE 'UTC')::int, 1, $4, $4) \
         ON CONFLICT (workspace_id, doc_type, period_year) WHERE deleted_at IS NULL \
         DO UPDATE SET last_number = document_number_counters.last_number + 1, updated_by = $4 \
         RETURNING period_year, last_number",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(doc_type)
    .bind(user)
    .fetch_one(tx)
    .await?;
    Ok(format!("{prefix}-{year}-{number:05}"))
}

/// A keyset page over `id` (`UUIDv7`, so creation order). Newest first by default.
pub(crate) struct Paging {
    pub limit: u32,
    pub sort: SortSpec,
    pub after: Option<Uuid>,
}

impl Paging {
    pub(crate) fn new(params: &ListParams) -> ApiResult<Self> {
        let limit = params.limit()?;
        let sort = SortSpec::parse(params.sort.as_deref(), &["id"], "-id")?;
        let after = params.cursor(&sort)?.map(|c| c.id);
        Ok(Self { limit, sort, after })
    }

    /// The comparison and the direction of the query.
    pub(crate) const fn dir(&self) -> (&'static str, &'static str) {
        if self.sort.descending {
            ("<", "DESC")
        } else {
            (">", "ASC")
        }
    }

    pub(crate) const fn fetch(&self) -> i64 {
        self.limit as i64 + 1
    }

    pub(crate) fn page<T>(&self, rows: Vec<T>, id: impl Fn(&T) -> Uuid) -> Page<T> {
        Page::from_rows(rows, self.limit, &self.sort, |row| Cursor {
            key: Value::Null,
            id: id(row),
        })
    }
}

// --- permissions ---------------------------------------------------------------------------

/// Who plans and closes trips: the warehouse, or the sales office (sales and delivery).
fn is_planner(ctx: &RequestContext) -> bool {
    ctx.has_permission("warehouse.manage")
        || (ctx.has_permission("sales.manage") && ctx.has_permission("delivery.perform"))
}

fn require_planner(ctx: &RequestContext) -> ApiResult<()> {
    if is_planner(ctx) {
        Ok(())
    } else {
        Err(forbidden())
    }
}

const READ: &[Permission] = &[
    Permission::SalesView,
    Permission::WarehouseManage,
    Permission::DeliveryPerform,
];

/// A driver sees and serves only the trips that name them.
fn only_own(ctx: &RequestContext) -> Option<Uuid> {
    (ctx.has_permission("delivery.perform") && !is_planner(ctx)).then_some(ctx.identity.user_id)
}

// --- shapes --------------------------------------------------------------------------------

/// A vehicle.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Vehicle {
    pub id: Uuid,
    pub plate: String,
    pub name: String,
    pub kind: String,
    pub capacity_units: Option<i32>,
    pub driver_name: Option<String>,
    pub active: bool,
    pub version: i64,
}

const VEHICLE_SQL: &str = "SELECT id, plate, name, kind, capacity_units, driver_name, active, \
    version FROM vehicles WHERE deleted_at IS NULL";

/// Body of `POST /vehicles`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateVehicle {
    pub plate: String,
    pub name: Option<String>,
    pub kind: Option<String>,
    pub capacity_units: Option<i32>,
    pub driver_name: Option<String>,
}

/// Body of `PATCH /vehicles/{id}`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateVehicle {
    pub name: Option<String>,
    pub capacity_units: Option<i32>,
    pub driver_name: Option<String>,
    pub active: Option<bool>,
}

/// A trip.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Shipment {
    pub id: Uuid,
    pub number: String,
    pub vehicle_id: Option<Uuid>,
    pub warehouse_id: Option<Uuid>,
    pub driver_id: Option<Uuid>,
    /// `planned`, `loading`, `in_transit`, `completed`, `cancelled`.
    pub status: String,
    pub planned_departure_at: Option<DateTime<Utc>>,
    pub departed_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
    pub notes: Option<String>,
    pub version: i64,
}

const SHIPMENT_SQL: &str = "SELECT id, number, vehicle_id, warehouse_id, driver_id, status, \
    planned_departure_at, departed_at, completed_at, notes, version \
    FROM shipments WHERE deleted_at IS NULL";

/// Body of `POST /shipments`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateShipment {
    pub vehicle_id: Option<Uuid>,
    pub warehouse_id: Option<Uuid>,
    /// A member of the workspace.
    pub driver_id: Option<Uuid>,
    pub planned_departure_at: Option<DateTime<Utc>>,
    pub notes: Option<String>,
}

/// Query of `GET /shipments`.
#[derive(Debug, Deserialize)]
pub struct ShipmentFilter {
    pub status: Option<String>,
    /// Planned departure day (UTC).
    pub date: Option<NaiveDate>,
}

/// A stop of a trip.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Stop {
    pub id: Uuid,
    pub seq: i32,
    pub name: String,
    pub address: Option<String>,
    pub contact_name: Option<String>,
    pub contact_phone: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub status: String,
    pub planned_at: Option<DateTime<Utc>>,
    pub arrived_at: Option<DateTime<Utc>>,
    pub customer_id: Option<Uuid>,
}

const STOP_SQL: &str = "SELECT id, seq, name, address, contact_name, contact_phone, latitude, \
    longitude, status, planned_at, arrived_at, \
    substring(notes FROM 'customer:([0-9a-f-]{36})')::uuid AS customer_id \
    FROM shipment_stops WHERE deleted_at IS NULL";

/// Body of `POST /shipments/{id}/stops`. Give `delivery_point_id`, `customer_id` or `name`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateStop {
    pub customer_id: Option<Uuid>,
    pub delivery_point_id: Option<Uuid>,
    pub name: Option<String>,
    pub address: Option<String>,
    pub contact_name: Option<String>,
    pub contact_phone: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub planned_at: Option<DateTime<Utc>>,
}

/// Body of `POST /shipments/{id}/stops/order`: every stop of the trip, in the new order.
#[derive(Debug, Deserialize, ToSchema)]
pub struct StopOrder {
    pub stop_ids: Vec<Uuid>,
}

/// A load line.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct LoadLine {
    pub id: Uuid,
    pub stop_id: Uuid,
    pub finished_product_id: Uuid,
    pub lot_code: Option<String>,
    pub quantity: i64,
}

const LINE_SQL: &str = "SELECT id, stop_id, finished_product_id, lot_code, \
    quantity::bigint AS quantity FROM shipment_load_lines WHERE deleted_at IS NULL";

/// Body of `POST /shipments/{id}/lines`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateLine {
    pub stop_id: Uuid,
    pub finished_product_id: Uuid,
    /// Lot code of the finished goods.
    pub lot_code: String,
    /// Number of packages.
    pub quantity: i64,
}

/// A recorded delivery of one product at one stop.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Delivery {
    pub id: Uuid,
    pub stop_id: Uuid,
    pub finished_product_id: Uuid,
    pub quantity: i64,
    pub returned_quantity: i64,
    /// `delivered`, `partial`, `refused`.
    pub status: String,
    pub receiver_name: String,
    /// Reason of a partial delivery or a refusal.
    pub receiver_note: Option<String>,
    pub signature_file_id: Option<Uuid>,
    pub delivered_at: Option<DateTime<Utc>>,
    pub version: i64,
}

const DELIVERY_SQL: &str = "SELECT id, stop_id, finished_product_id, quantity::bigint AS quantity, \
    returned_quantity::bigint AS returned_quantity, status, receiver_name, receiver_note, \
    signature_file_id, delivered_at, version FROM deliveries WHERE deleted_at IS NULL";

/// Vehicle load against its capacity. A warning, never a refusal.
#[derive(Debug, Serialize, ToSchema)]
pub struct Capacity {
    pub capacity_units: Option<i32>,
    pub loaded_units: i64,
    pub loaded_volume_l: f64,
    pub over: bool,
}

/// `loaded = delivered + returned` per product.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Balance {
    pub finished_product_id: Uuid,
    pub loaded: i64,
    pub delivered: i64,
    pub returned: i64,
}

/// A trip with everything on it.
#[derive(Debug, Serialize, ToSchema)]
pub struct ShipmentDetail {
    pub shipment: Shipment,
    pub stops: Vec<Stop>,
    pub lines: Vec<LoadLine>,
    pub deliveries: Vec<Delivery>,
    pub capacity: Capacity,
    pub balance: Vec<Balance>,
}

/// One loaded line in the body of `depart`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct Loaded {
    pub line_id: Uuid,
    pub quantity: i64,
}

/// Body of `POST /shipments/{id}/depart`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct DepartBody {
    pub loaded: Vec<Loaded>,
}

/// One product of a delivery.
#[derive(Debug, Deserialize, ToSchema)]
pub struct DeliveryItem {
    pub finished_product_id: Uuid,
    /// Delivered packages; `0` is a refusal.
    pub quantity: i64,
    /// Sales order line that this delivery fulfils.
    pub sales_order_line_id: Option<Uuid>,
}

/// Body of `POST /shipments/{id}/stops/{stop_id}/deliveries`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateDelivery {
    pub receiver_name: String,
    /// Required when a product is delivered in part or refused.
    pub reason: Option<String>,
    pub signature_file_id: Option<Uuid>,
    /// Entered from a paper list after a lost connection.
    #[serde(default)]
    pub entered_from_paper: bool,
    /// Every product loaded for this stop, one time each.
    pub items: Vec<DeliveryItem>,
    /// Kegs left with the customer of the stop.
    #[serde(default)]
    pub delivered_container_ids: Vec<Uuid>,
    /// Empty kegs collected at the stop.
    #[serde(default)]
    pub collected_container_ids: Vec<Uuid>,
    /// Deposit per keg when it differs from the product card.
    pub deposit_amount: Option<String>,
    pub deposit_currency: Option<String>,
}

/// The answer of a delivery.
#[derive(Debug, Serialize, ToSchema)]
pub struct DeliveryResult {
    pub deliveries: Vec<Delivery>,
    pub kegs: Vec<keg_tracking::KegResult>,
}

/// Body of `POST /deliveries/{id}/correction`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CorrectDelivery {
    pub quantity: i64,
    pub reason: String,
}

/// Goods that came back on the vehicle.
#[derive(Debug, Deserialize, ToSchema)]
pub struct Returned {
    pub finished_product_id: Uuid,
    pub quantity: i64,
}

/// Body of `POST /shipments/{id}/close`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CloseBody {
    pub returns: Vec<Returned>,
    /// Required when `loaded` is not `delivered + returned`.
    pub difference_reason: Option<String>,
}

/// Body of `POST /shipments/{id}/cancel`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CancelBody {
    pub reason: String,
}

/// An approved sales order that waits for a trip.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Candidate {
    pub id: Uuid,
    pub order_no: String,
    pub customer_id: Uuid,
    pub customer_name: String,
    pub delivery_point_id: Option<Uuid>,
    pub city: Option<String>,
    pub requested_delivery_date: Option<NaiveDate>,
    pub status: String,
}

/// Query of `GET /shipment-candidates`.
#[derive(Debug, Deserialize)]
pub struct CandidateFilter {
    /// Requested delivery day or earlier.
    pub date: Option<NaiveDate>,
    pub city: Option<String>,
}

// --- queries -------------------------------------------------------------------------------

async fn fetch_vehicle(tx: &mut PgConnection, id: Uuid) -> ApiResult<Vehicle> {
    sqlx::query_as(AssertSqlSafe(format!("{VEHICLE_SQL} AND id = $1")))
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

/// Reads a trip; `FOR UPDATE` serialises all writes of one trip.
async fn fetch_shipment(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    lock: bool,
) -> ApiResult<Shipment> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    let shipment: Shipment =
        sqlx::query_as(AssertSqlSafe(format!("{SHIPMENT_SQL} AND id = $1{lock}")))
            .bind(id)
            .fetch_optional(tx)
            .await?
            .ok_or_else(not_found)?;
    match only_own(ctx) {
        Some(user) if shipment.driver_id != Some(user) => Err(not_found()),
        _ => Ok(shipment),
    }
}

async fn stops_of(tx: &mut PgConnection, shipment: Uuid) -> ApiResult<Vec<Stop>> {
    Ok(sqlx::query_as(AssertSqlSafe(format!(
        "{STOP_SQL} AND shipment_id = $1 ORDER BY seq"
    )))
    .bind(shipment)
    .fetch_all(tx)
    .await?)
}

async fn lines_of(tx: &mut PgConnection, shipment: Uuid) -> ApiResult<Vec<LoadLine>> {
    Ok(sqlx::query_as(AssertSqlSafe(format!(
        "{LINE_SQL} AND shipment_id = $1 ORDER BY id"
    )))
    .bind(shipment)
    .fetch_all(tx)
    .await?)
}

/// Loaded, delivered and returned per product. Returned is counted from the ledger, so it shows
/// after the trip is closed.
async fn balance_of(tx: &mut PgConnection, shipment: Uuid) -> ApiResult<Vec<Balance>> {
    Ok(sqlx::query_as(
        "SELECT l.finished_product_id, sum(l.quantity)::bigint AS loaded, \
             coalesce((SELECT sum(d.quantity) FROM deliveries d WHERE d.shipment_id = $1 \
                 AND d.finished_product_id = l.finished_product_id \
                 AND d.deleted_at IS NULL), 0)::bigint AS delivered, \
             coalesce((SELECT sum(m.quantity) FROM finished_goods_movements m \
                 JOIN finished_goods_lots f ON f.id = m.lot_id \
                 WHERE m.reference_id = $1 AND m.kind = 'return' \
                 AND f.finished_product_id = l.finished_product_id), 0)::bigint AS returned \
         FROM shipment_load_lines l WHERE l.shipment_id = $1 AND l.deleted_at IS NULL \
         GROUP BY l.finished_product_id ORDER BY l.finished_product_id",
    )
    .bind(shipment)
    .fetch_all(tx)
    .await?)
}

async fn capacity_of(tx: &mut PgConnection, shipment: &Shipment) -> ApiResult<Capacity> {
    let (units, volume): (i64, f64) = sqlx::query_as(
        "SELECT coalesce(sum(l.quantity), 0)::bigint, \
             coalesce(sum(l.quantity::float8 * p.volume_l), 0)::float8 \
         FROM shipment_load_lines l \
         JOIN finished_products f ON f.id = l.finished_product_id \
         JOIN package_types p ON p.id = f.package_type_id \
         WHERE l.shipment_id = $1 AND l.deleted_at IS NULL",
    )
    .bind(shipment.id)
    .fetch_one(&mut *tx)
    .await?;
    let capacity_units: Option<i32> =
        sqlx::query_scalar("SELECT capacity_units FROM vehicles WHERE id = $1")
            .bind(shipment.vehicle_id)
            .fetch_optional(tx)
            .await?
            .flatten();
    Ok(Capacity {
        capacity_units,
        loaded_units: units,
        loaded_volume_l: volume,
        over: capacity_units.is_some_and(|c| units > i64::from(c)),
    })
}

async fn detail(tx: &mut PgConnection, shipment: Shipment) -> ApiResult<ShipmentDetail> {
    let stops = stops_of(tx, shipment.id).await?;
    let lines = lines_of(tx, shipment.id).await?;
    let deliveries = sqlx::query_as(AssertSqlSafe(format!(
        "{DELIVERY_SQL} AND shipment_id = $1 ORDER BY id"
    )))
    .bind(shipment.id)
    .fetch_all(&mut *tx)
    .await?;
    let capacity = capacity_of(tx, &shipment).await?;
    let balance = balance_of(tx, shipment.id).await?;
    Ok(ShipmentDetail {
        shipment,
        stops,
        lines,
        deliveries,
        capacity,
        balance,
    })
}

/// Sellable packages of a lot code that no other waiting trip has planned. Refuses a lot that
/// is blocked, destroyed or in quarantine.
async fn check_lot(
    tx: &mut PgConnection,
    product: Uuid,
    lot_code: &str,
    quantity: i64,
    shipment: Uuid,
) -> ApiResult<()> {
    let lots: Vec<(String, i32)> = sqlx::query_as(
        "SELECT status, quantity FROM finished_goods_lots \
         WHERE finished_product_id = $1 AND lot_code = $2 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(product)
    .bind(lot_code)
    .fetch_all(&mut *tx)
    .await?;
    if lots.is_empty() {
        // Wrong product or unknown lot.
        return Err(issue("/lot_code", "lot_not_of_product"));
    }
    if lots.iter().any(|(s, _)| s == "blocked" || s == "destroyed") {
        return Err(conflict("/lot_code", "lot_blocked"));
    }
    let sellable: i64 = lots
        .iter()
        .filter(|(s, _)| s == "sellable")
        .map(|(_, q)| i64::from(*q))
        .sum();
    if sellable == 0 && lots.iter().all(|(s, _)| s == "quarantine") {
        return Err(conflict("/lot_code", "lot_not_released"));
    }
    let planned: i64 = sqlx::query_scalar(
        "SELECT coalesce(sum(l.quantity), 0)::bigint FROM shipment_load_lines l \
         JOIN shipments s ON s.id = l.shipment_id \
         WHERE l.finished_product_id = $1 AND l.lot_code = $2 AND l.deleted_at IS NULL \
           AND s.status IN ('planned', 'loading') AND s.id <> $3",
    )
    .bind(product)
    .bind(lot_code)
    .bind(shipment)
    .fetch_one(tx)
    .await?;
    if quantity > sellable - planned {
        return Err(conflict("/quantity", "insufficient_stock"));
    }
    Ok(())
}

/// Takes the packages from the sellable lots of the code, first expiry first.
async fn take_stock(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    shipment: Uuid,
    line: &LoadLine,
) -> ApiResult<()> {
    let lots: Vec<(Uuid, String, i32)> = sqlx::query_as(
        "SELECT id, status, quantity FROM finished_goods_lots \
         WHERE finished_product_id = $1 AND lot_code = $2 AND deleted_at IS NULL \
         ORDER BY expires_on NULLS LAST, id FOR UPDATE",
    )
    .bind(line.finished_product_id)
    .bind(&line.lot_code)
    .fetch_all(&mut *tx)
    .await?;
    if lots.iter().any(|(_, s, _)| s == "blocked" || s == "destroyed") {
        return Err(conflict("/lot_code", "lot_blocked"));
    }
    let mut left = line.quantity;
    for (lot, status, stock) in lots {
        let take = left.min(i64::from(stock));
        if status != "sellable" || take <= 0 {
            continue;
        }
        move_stock(tx, ws, user, lot, "ship", -take, shipment).await?;
        left -= take;
    }
    if left > 0 {
        return Err(conflict("/quantity", "insufficient_stock"));
    }
    Ok(())
}

async fn move_stock(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    lot: Uuid,
    kind: &str,
    quantity: i64,
    shipment: Uuid,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO finished_goods_movements \
             (id, workspace_id, lot_id, kind, quantity, reference_kind, reference_id, created_by) \
         VALUES ($1, $2, $3, $4, $5::int, 'shipment', $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(lot)
    .bind(kind)
    .bind(quantity)
    .bind(shipment)
    .bind(user)
    .execute(tx)
    .await
    .map_err(db_error)?;
    Ok(())
}

/// Adds `delta` packages to the fulfilled quantity of an order line and settles the order.
async fn fulfil(tx: &mut PgConnection, user: Uuid, line: Uuid, delta: i64) -> ApiResult<()> {
    let (order, complete): (Uuid, bool) = sqlx::query_as(
        "UPDATE sales_order_lines SET fulfilled_quantity = fulfilled_quantity + $2, \
             updated_by = $3 WHERE id = $1 RETURNING order_id, fulfilled_quantity >= quantity",
    )
    .bind(line)
    .bind(delta)
    .bind(user)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_error)?;
    if complete {
        sqlx::query(
            "UPDATE sales_order_reservations SET status = 'consumed', consumed_at = now(), \
                 updated_by = $2 WHERE sales_order_line_id = $1 AND status = 'active'",
        )
        .bind(line)
        .bind(user)
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query(
        "UPDATE sales_orders o SET status = CASE \
             WHEN NOT EXISTS (SELECT 1 FROM sales_order_lines l WHERE l.order_id = o.id \
                 AND l.deleted_at IS NULL AND l.fulfilled_quantity < l.quantity) THEN 'fulfilled' \
             WHEN EXISTS (SELECT 1 FROM sales_order_lines l WHERE l.order_id = o.id \
                 AND l.deleted_at IS NULL AND l.fulfilled_quantity > 0) THEN 'partially_fulfilled' \
             ELSE 'approved' END, updated_by = $2 \
         WHERE o.id = $1 AND o.status IN ('approved', 'partially_fulfilled', 'fulfilled')",
    )
    .bind(order)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

async fn check_driver(tx: &mut PgConnection, driver: Option<Uuid>) -> ApiResult<()> {
    let Some(driver) = driver else {
        return Ok(());
    };
    let member: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members WHERE user_id = $1 \
         AND status = 'active' AND deleted_at IS NULL)",
    )
    .bind(driver)
    .fetch_one(tx)
    .await?;
    if member {
        Ok(())
    } else {
        Err(issue("/driver_id", "reference_not_found"))
    }
}

/// Stops and lines can change only before departure.
fn require_open(shipment: &Shipment) -> ApiResult<()> {
    if matches!(shipment.status.as_str(), "planned" | "loading") {
        Ok(())
    } else {
        Err(conflict("/status", "already_departed"))
    }
}

/// Moves the trip to `status` and writes the audit row.
async fn set_status(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    id: Uuid,
    status: &str,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE shipments SET status = $2, updated_by = $3, \
             departed_at = CASE WHEN $2 = 'in_transit' THEN now() ELSE departed_at END, \
             completed_at = CASE WHEN $2 = 'completed' THEN now() ELSE completed_at END \
         WHERE id = $1",
    )
    .bind(id)
    .bind(status)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(
        tx,
        ctx,
        ws,
        AuditEvent::TradeStateChange,
        "shipment",
        id,
        json!({"status": status}),
    )
    .await
}

// --- vehicles ------------------------------------------------------------------------------

/// Lists vehicles.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/vehicles", tag = "shipments",
    operation_id = "vehicle_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Vehicles", body = Page<Vehicle>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn vehicle_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<axum::Json<Page<Vehicle>>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, READ)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Vehicle> = sqlx::query_as(AssertSqlSafe(format!(
        "{VEHICLE_SQL} AND ($1::uuid IS NULL OR id {cmp} $1) ORDER BY id {dir} LIMIT $2"
    )))
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.id)))
}

/// Adds a vehicle.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/vehicles", tag = "shipments",
    operation_id = "vehicle_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = CreateVehicle, example = json!({"plate": "34 ABC 1", "capacity_units": 40})),
    responses((status = 201, description = "Created", body = Vehicle,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000001", "plate": "34 ABC 1",
            "name": "", "kind": "van", "capacity_units": 40, "driver_name": null,
            "active": true, "version": 1}))))]
pub async fn vehicle_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiJson(body): ApiJson<CreateVehicle>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO vehicles (id, workspace_id, plate, name, kind, capacity_units, driver_name, \
             created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(text("/plate", &body.plate, 20)?)
    .bind(optional("/name", body.name.as_deref(), 200)?.unwrap_or_default())
    .bind(body.kind.as_deref().unwrap_or("van"))
    .bind(body.capacity_units)
    .bind(optional("/driver_name", body.driver_name.as_deref(), 200)?)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let vehicle = fetch_vehicle(&mut tx, id).await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeCreate, "vehicle", id, json!({"id": id})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::CREATED, vehicle.version, &vehicle))
}

/// Changes or deactivates a vehicle.
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/vehicles/{id}", tag = "shipments",
    operation_id = "vehicle_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Vehicle"),
        ("If-Match" = String, Header, description = "Version")),
    request_body(content = UpdateVehicle, content_type = "application/merge-patch+json",
        example = json!({"active": false})),
    responses((status = 200, description = "Updated", body = Vehicle,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000001", "plate": "34 ABC 1",
            "name": "", "kind": "van", "capacity_units": 40, "driver_name": null,
            "active": false, "version": 2}))))]
pub async fn vehicle_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(body): MergePatch<UpdateVehicle>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query("SELECT id FROM vehicles WHERE id = $1 FOR UPDATE")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    let before = fetch_vehicle(&mut tx, id).await?;
    let snapshot = serde_json::to_value(&before).unwrap_or_default();
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || snapshot)?;
    sqlx::query(
        "UPDATE vehicles SET name = coalesce($2, name), \
             capacity_units = coalesce($3, capacity_units), \
             driver_name = coalesce($4, driver_name), active = coalesce($5, active), \
             updated_by = $6 WHERE id = $1",
    )
    .bind(id)
    .bind(optional("/name", body.name.as_deref(), 200)?)
    .bind(body.capacity_units)
    .bind(optional("/driver_name", body.driver_name.as_deref(), 200)?)
    .bind(body.active)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let vehicle = fetch_vehicle(&mut tx, id).await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeUpdate, "vehicle", id,
        json!({"version": vehicle.version})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, vehicle.version, &vehicle))
}

// --- trips ---------------------------------------------------------------------------------

/// Orders that wait for a trip.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/shipment-candidates", tag = "shipments",
    operation_id = "shipmentcandidate_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("date" = Option<String>, Query, description = "Requested on or before this day"),
        ("city" = Option<String>, Query, description = "City of the delivery point"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Waiting orders", body = Page<Candidate>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn shipmentcandidate_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CandidateFilter>,
) -> ApiResult<axum::Json<Page<Candidate>>> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Candidate> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT o.id, o.order_no, o.customer_id, c.name AS customer_name, o.delivery_point_id, \
             p.city, o.requested_delivery_date, o.status \
         FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
         LEFT JOIN customer_delivery_points p ON p.id = o.delivery_point_id \
         WHERE o.deleted_at IS NULL AND o.status IN ('approved', 'partially_fulfilled') \
           AND ($1::date IS NULL OR o.requested_delivery_date <= $1) \
           AND ($2::text IS NULL OR lower(p.city) = lower($2)) \
           AND ($3::uuid IS NULL OR o.id {cmp} $3) ORDER BY o.id {dir} LIMIT $4"
    )))
    .bind(filter.date)
    .bind(filter.city)
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.id)))
}

/// Lists trips. A driver sees only their own.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/shipments", tag = "shipments",
    operation_id = "shipment_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("date" = Option<String>, Query, description = "Planned departure day (UTC)"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Trips", body = Page<Shipment>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn shipment_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ShipmentFilter>,
) -> ApiResult<axum::Json<Page<Shipment>>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, READ)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Shipment> = sqlx::query_as(AssertSqlSafe(format!(
        "{SHIPMENT_SQL} AND ($1::text IS NULL OR status = $1) \
           AND ($2::date IS NULL OR (planned_departure_at AT TIME ZONE 'UTC')::date = $2) \
           AND ($3::uuid IS NULL OR driver_id = $3) \
           AND ($4::uuid IS NULL OR id {cmp} $4) ORDER BY id {dir} LIMIT $5"
    )))
    .bind(filter.status)
    .bind(filter.date)
    .bind(only_own(&ctx))
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.id)))
}

/// Plans a trip and gives it the next `SVK` number.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments", tag = "shipments",
    operation_id = "shipment_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = CreateShipment, example = json!({"notes": "North route"})),
    responses((status = 201, description = "Created", body = Shipment,
        example = shipment_example("planned"))))]
pub async fn shipment_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiJson(body): ApiJson<CreateShipment>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let user = ctx.identity.user_id;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    check_driver(&mut tx, body.driver_id).await?;
    let number = next_number(&mut tx, ws, user, "shipment", "SVK").await?;
    sqlx::query(
        "INSERT INTO shipments (id, workspace_id, number, vehicle_id, warehouse_id, driver_id, \
             planned_departure_at, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(&number)
    .bind(body.vehicle_id)
    .bind(body.warehouse_id)
    .bind(body.driver_id)
    .bind(body.planned_departure_at)
    .bind(optional("/notes", body.notes.as_deref(), 2000)?)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeCreate, "shipment", id,
        json!({"number": number})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::CREATED, shipment.version, &shipment))
}

fn shipment_example(status: &str) -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000002", "number": "SVK-2026-00001",
        "vehicle_id": null, "warehouse_id": null, "driver_id": null, "status": status,
        "planned_departure_at": null, "departed_at": null, "completed_at": null,
        "notes": null, "version": 1})
}

fn detail_example() -> Value {
    json!({"shipment": shipment_example("loading"), "stops": [], "lines": [], "deliveries": [],
        "capacity": {"capacity_units": 40, "loaded_units": 0, "loaded_volume_l": 0.0,
            "over": false}, "balance": []})
}

/// One trip with stops, load, deliveries, capacity warning and balance.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/shipments/{id}", tag = "shipments",
    operation_id = "shipment_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    responses((status = 200, description = "Trip", body = ShipmentDetail,
        example = detail_example())))]
pub async fn shipment_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    let version = shipment.version;
    let body = detail(&mut tx, shipment).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, version, &body))
}

/// Changes vehicle, warehouse, driver, departure time or notes before departure.
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/shipments/{id}", tag = "shipments",
    operation_id = "shipment_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("If-Match" = String, Header, description = "Version")),
    request_body(content = CreateShipment, content_type = "application/merge-patch+json",
        example = json!({"notes": "Leave at 9"})),
    responses((status = 200, description = "Updated", body = Shipment,
        example = shipment_example("planned"))))]
pub async fn shipment_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(body): MergePatch<CreateShipment>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_shipment(&mut tx, &ctx, id, true).await?;
    let snapshot = serde_json::to_value(&before).unwrap_or_default();
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || snapshot)?;
    require_open(&before)?;
    check_driver(&mut tx, body.driver_id).await?;
    sqlx::query(
        "UPDATE shipments SET vehicle_id = coalesce($2, vehicle_id), \
             warehouse_id = coalesce($3, warehouse_id), driver_id = coalesce($4, driver_id), \
             planned_departure_at = coalesce($5, planned_departure_at), \
             notes = coalesce($6, notes), updated_by = $7 WHERE id = $1",
    )
    .bind(id)
    .bind(body.vehicle_id)
    .bind(body.warehouse_id)
    .bind(body.driver_id)
    .bind(body.planned_departure_at)
    .bind(optional("/notes", body.notes.as_deref(), 2000)?)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeUpdate, "shipment", id,
        json!({"version": shipment.version})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, shipment.version, &shipment))
}

/// Adds a stop at the end of the route. The customer card gives name, address and contact.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/stops",
    tag = "shipments", operation_id = "shipmentstop_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    request_body(content = CreateStop, example = json!({"name": "Harbour Pub"})),
    responses((status = 201, description = "Created", body = Stop,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000003", "seq": 1,
            "name": "Harbour Pub", "address": null, "contact_name": null,
            "contact_phone": null, "latitude": null, "longitude": null, "status": "pending",
            "planned_at": null, "arrived_at": null, "customer_id": null}))))]
pub async fn shipmentstop_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CreateStop>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_open(&fetch_shipment(&mut tx, &ctx, id, true).await?)?;
    let mut customer = body.customer_id;
    let mut name = body.name.clone();
    let mut address = body.address.clone();
    let mut contact = body.contact_name.clone();
    let mut phone = body.contact_phone.clone();
    if let Some(point) = body.delivery_point_id {
        let row: (Uuid, String, Option<String>, Option<String>, Option<String>) = sqlx::query_as(
            "SELECT customer_id, name, address, contact_name, phone \
             FROM customer_delivery_points WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(point)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| issue("/delivery_point_id", "reference_not_found"))?;
        if customer.is_some_and(|c| c != row.0) {
            return Err(issue("/customer_id", "other_customer"));
        }
        customer = Some(row.0);
        name = name.or(Some(row.1));
        address = address.or(row.2);
        contact = contact.or(row.3);
        phone = phone.or(row.4);
    }
    if let Some(c) = customer {
        let row: (String, Option<String>) = sqlx::query_as(
            "SELECT name, address FROM customers WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(c)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| issue("/customer_id", "reference_not_found"))?;
        name = name.or(Some(row.0));
        address = address.or(row.1);
    }
    let stop = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO shipment_stops (id, workspace_id, shipment_id, seq, name, address, \
             contact_name, contact_phone, latitude, longitude, planned_at, notes, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, (SELECT coalesce(max(seq), 0) + 1 FROM shipment_stops \
             WHERE shipment_id = $3 AND deleted_at IS NULL), $4, $5, $6, $7, $8, $9, $10, $11, \
             $12, $12)",
    )
    .bind(stop)
    .bind(ws)
    .bind(id)
    .bind(text("/name", name.as_deref().unwrap_or_default(), 200)?)
    .bind(address)
    .bind(optional("/contact_name", contact.as_deref(), 200)?)
    .bind(optional("/contact_phone", phone.as_deref(), 40)?)
    .bind(body.latitude)
    .bind(body.longitude)
    .bind(body.planned_at)
    .bind(customer.map(|c| format!("{CUSTOMER_TAG}{c}")))
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let row: Stop = sqlx::query_as(AssertSqlSafe(format!("{STOP_SQL} AND id = $1")))
        .bind(stop)
        .fetch_one(&mut *tx)
        .await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeCreate, "shipment_stop", stop,
        json!({"shipment_id": id, "customer_id": customer})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::CREATED, 1, &row))
}

/// Puts the stops in a new order.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/stops/order",
    tag = "shipments", operation_id = "shipmentstop_reorder",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    request_body(content = StopOrder,
        example = json!({"stop_ids": ["0192f1c0-7a3b-7000-8000-000000000003"]})),
    responses((status = 200, description = "New order", body = ShipmentDetail,
        example = detail_example())))]
pub async fn shipmentstop_reorder(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<StopOrder>,
) -> ApiResult<axum::Json<ShipmentDetail>> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, true).await?;
    require_open(&shipment)?;
    let mut have: Vec<Uuid> = stops_of(&mut tx, id).await?.iter().map(|s| s.id).collect();
    let mut given = body.stop_ids.clone();
    have.sort_unstable();
    given.sort_unstable();
    if have != given {
        return Err(issue("/stop_ids", "must_list_every_stop"));
    }
    // Two passes, so the unique index of `seq` never sees a duplicate.
    sqlx::query("UPDATE shipment_stops SET seq = seq + 100000 WHERE shipment_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    for (seq, stop) in (1_i32..).zip(&body.stop_ids) {
        sqlx::query("UPDATE shipment_stops SET seq = $2, updated_by = $3 WHERE id = $1")
            .bind(stop)
            .bind(seq)
            .bind(ctx.identity.user_id)
            .execute(&mut *tx)
            .await?;
    }
    audit(&mut tx, &ctx, ws, AuditEvent::TradeUpdate, "shipment", id,
        json!({"stop_ids": body.stop_ids})).await?;
    let out = detail(&mut tx, shipment).await?;
    tx.commit().await?;
    Ok(axum::Json(out))
}

/// Puts goods of one lot on the trip for one stop. A blocked lot or a lot of another product
/// is refused.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/lines",
    tag = "shipments", operation_id = "shipmentline_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    request_body(content = CreateLine, example = json!({
        "stop_id": "0192f1c0-7a3b-7000-8000-000000000003",
        "finished_product_id": "0192f1c0-7a3b-7000-8000-000000000004",
        "lot_code": "P-1", "quantity": 4})),
    responses((status = 201, description = "Created", body = LoadLine,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000005",
            "stop_id": "0192f1c0-7a3b-7000-8000-000000000003",
            "finished_product_id": "0192f1c0-7a3b-7000-8000-000000000004",
            "lot_code": "P-1", "quantity": 4}))))]
pub async fn shipmentline_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CreateLine>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    if !(1..=1_000_000).contains(&body.quantity) {
        return Err(issue("/quantity", "out_of_range"));
    }
    let lot_code = text("/lot_code", &body.lot_code, 100)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_open(&fetch_shipment(&mut tx, &ctx, id, true).await?)?;
    if !stops_of(&mut tx, id).await?.iter().any(|s| s.id == body.stop_id) {
        return Err(issue("/stop_id", "reference_not_found"));
    }
    let same: i64 = sqlx::query_scalar(
        "SELECT coalesce(sum(quantity), 0)::bigint FROM shipment_load_lines \
         WHERE shipment_id = $1 AND finished_product_id = $2 AND lot_code = $3 \
           AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(body.finished_product_id)
    .bind(&lot_code)
    .fetch_one(&mut *tx)
    .await?;
    check_lot(&mut tx, body.finished_product_id, &lot_code, same + body.quantity, id).await?;
    let line = LoadLine {
        id: Uuid::now_v7(),
        stop_id: body.stop_id,
        finished_product_id: body.finished_product_id,
        lot_code: Some(lot_code),
        quantity: body.quantity,
    };
    sqlx::query(
        "INSERT INTO shipment_load_lines (id, workspace_id, shipment_id, stop_id, \
             finished_product_id, lot_code, quantity, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(line.id)
    .bind(ws)
    .bind(id)
    .bind(line.stop_id)
    .bind(line.finished_product_id)
    .bind(&line.lot_code)
    .bind(line.quantity)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeCreate, "shipment_load_line", line.id,
        json!({"shipment_id": id, "quantity": line.quantity})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::CREATED, 1, &line))
}

/// Takes a planned line off the trip (before departure only).
#[utoipa::path(delete, path = "/v1/workspaces/{workspace_id}/shipments/{id}/lines/{line_id}",
    tag = "shipments", operation_id = "shipmentline_remove",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("line_id" = Uuid, Path, description = "Load line")),
    responses((status = 204, description = "Removed")))]
pub async fn shipmentline_remove(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id, line)): Path<(Uuid, Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_open(&fetch_shipment(&mut tx, &ctx, id, true).await?)?;
    let done = sqlx::query(
        "UPDATE shipment_load_lines SET deleted_at = now(), updated_by = $3 \
         WHERE id = $1 AND shipment_id = $2 AND deleted_at IS NULL",
    )
    .bind(line)
    .bind(id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(not_found());
    }
    audit(&mut tx, &ctx, ws, AuditEvent::TradeUpdate, "shipment_load_line", line,
        json!({"removed": true})).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Starts loading.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/loading",
    tag = "shipments", operation_id = "shipment_load",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    responses((status = 200, description = "Loading", body = Shipment,
        example = shipment_example("loading"))))]
pub async fn shipment_load(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<axum::Json<Shipment>> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, true).await?;
    if shipment.status != "planned" {
        return Err(conflict("/status", "not_planned"));
    }
    set_status(&mut tx, &ctx, ws, id, "loading").await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    tx.commit().await?;
    Ok(axum::Json(shipment))
}

/// Ends loading and leaves. Every line must be loaded in full; the goods leave the stock.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/depart",
    tag = "shipments", operation_id = "shipment_depart",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    request_body(content = DepartBody, example = json!({"loaded": [
        {"line_id": "0192f1c0-7a3b-7000-8000-000000000005", "quantity": 4}]})),
    responses((status = 200, description = "In transit", body = Shipment,
        example = shipment_example("in_transit"))))]
pub async fn shipment_depart(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<DepartBody>,
) -> ApiResult<axum::Json<Shipment>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, &[Permission::WarehouseManage, Permission::DeliveryPerform])?;
    let mut tx = ctx.begin(&state.db).await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, true).await?;
    if shipment.status != "loading" {
        return Err(conflict("/status", "not_loading"));
    }
    let lines = lines_of(&mut tx, id).await?;
    let complete = !lines.is_empty()
        && lines.len() == body.loaded.len()
        && lines.iter().all(|l| {
            body.loaded
                .iter()
                .any(|x| x.line_id == l.id && x.quantity == l.quantity)
        });
    if !complete {
        return Err(conflict("/loaded", "loading_incomplete"));
    }
    for line in &lines {
        take_stock(&mut tx, ws, ctx.identity.user_id, id, line).await?;
    }
    set_status(&mut tx, &ctx, ws, id, "in_transit").await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    tx.commit().await?;
    Ok(axum::Json(shipment))
}

fn delivery_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000006",
        "stop_id": "0192f1c0-7a3b-7000-8000-000000000003",
        "finished_product_id": "0192f1c0-7a3b-7000-8000-000000000004", "quantity": 4,
        "returned_quantity": 0, "status": "delivered", "receiver_name": "Ada",
        "receiver_note": null, "signature_file_id": null,
        "delivered_at": "2026-12-30T10:00:00Z", "version": 1})
}

/// Records the delivery of one stop, with the kegs left and collected. One stop is delivered
/// one time, so a second submission changes nothing and is refused.
#[utoipa::path(post,
    path = "/v1/workspaces/{workspace_id}/shipments/{id}/stops/{stop_id}/deliveries",
    tag = "shipments", operation_id = "delivery_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip"),
        ("stop_id" = Uuid, Path, description = "Stop")),
    request_body(content = CreateDelivery, example = json!({"receiver_name": "Ada", "items": [
        {"finished_product_id": "0192f1c0-7a3b-7000-8000-000000000004", "quantity": 4}]})),
    responses((status = 201, description = "Recorded", body = DeliveryResult,
        example = json!({"deliveries": [delivery_example()], "kegs": []}))))]
pub async fn delivery_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id, stop_id)): Path<(Uuid, Uuid, Uuid)>,
    ApiJson(body): ApiJson<CreateDelivery>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, &[Permission::DeliveryPerform])?;
    let user = ctx.identity.user_id;
    let receiver = text("/receiver_name", &body.receiver_name, 200)?;
    let reason = optional("/reason", body.reason.as_deref(), 500)?;
    let deposit = DepositOverride::parse(
        body.deposit_amount.as_deref(),
        body.deposit_currency.as_deref(),
    )?;
    let mut tx = ctx.begin(&state.db).await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, true).await?;
    if shipment.status != "in_transit" {
        return Err(conflict("/status", "not_in_transit"));
    }
    let stop = stops_of(&mut tx, id)
        .await?
        .into_iter()
        .find(|s| s.id == stop_id)
        .ok_or_else(not_found)?;
    let done: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM deliveries WHERE stop_id = $1 AND deleted_at IS NULL)",
    )
    .bind(stop_id)
    .fetch_one(&mut *tx)
    .await?;
    if done {
        return Err(conflict("/stop_id", "already_delivered"));
    }
    if let Some(file) = body.signature_file_id {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM attachments WHERE id = $1 AND deleted_at IS NULL)",
        )
        .bind(file)
        .fetch_one(&mut *tx)
        .await?;
        if !exists {
            return Err(issue("/signature_file_id", "reference_not_found"));
        }
    }
    let loaded: Vec<(Uuid, i64)> = sqlx::query_as(
        "SELECT finished_product_id, sum(quantity)::bigint FROM shipment_load_lines \
         WHERE stop_id = $1 AND deleted_at IS NULL GROUP BY finished_product_id",
    )
    .bind(stop_id)
    .fetch_all(&mut *tx)
    .await?;
    let every_product_once = body.items.len() == loaded.len()
        && loaded
            .iter()
            .all(|(p, _)| body.items.iter().any(|i| i.finished_product_id == *p));
    if !every_product_once {
        return Err(issue("/items", "must_match_loaded_products"));
    }
    let mut ids = Vec::new();
    for item in &body.items {
        let loaded = loaded
            .iter()
            .find(|(p, _)| *p == item.finished_product_id)
            .map_or(0, |(_, q)| *q);
        if !(0..=loaded).contains(&item.quantity) {
            return Err(issue("/items/quantity", "out_of_range"));
        }
        let status = match item.quantity {
            0 => "refused",
            q if q < loaded => "partial",
            _ => "delivered",
        };
        if status != "delivered" && reason.is_none() {
            return Err(issue("/reason", "required"));
        }
        if let Some(line) = item.sales_order_line_id {
            let fits: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM sales_order_lines l \
                 JOIN sales_orders o ON o.id = l.order_id \
                 WHERE l.id = $1 AND l.finished_product_id = $2 AND l.deleted_at IS NULL \
                   AND o.status IN ('approved', 'partially_fulfilled') \
                   AND ($3::uuid IS NULL OR o.customer_id = $3))",
            )
            .bind(line)
            .bind(item.finished_product_id)
            .bind(stop.customer_id)
            .fetch_one(&mut *tx)
            .await?;
            if !fits {
                return Err(issue("/items/sales_order_line_id", "reference_not_found"));
            }
        }
        let mut notes: Vec<String> = Vec::new();
        if let Some(line) = item.sales_order_line_id {
            notes.push(format!("{ORDER_LINE_TAG}{line}"));
        }
        if body.entered_from_paper {
            notes.push("entered_from_paper".to_owned());
        }
        let delivery = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO deliveries (id, workspace_id, shipment_id, stop_id, \
                 finished_product_id, quantity, returned_quantity, receiver_name, \
                 receiver_note, signature_file_id, status, delivered_at, notes, \
                 created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), $12, $13, $13)",
        )
        .bind(delivery)
        .bind(ws)
        .bind(id)
        .bind(stop_id)
        .bind(item.finished_product_id)
        .bind(item.quantity)
        .bind(loaded - item.quantity)
        .bind(&receiver)
        .bind(if status == "delivered" { None } else { reason.clone() })
        .bind(body.signature_file_id)
        .bind(status)
        .bind((!notes.is_empty()).then(|| notes.join(" ")))
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
        if let Some(line) = item.sales_order_line_id
            && item.quantity > 0
        {
            fulfil(&mut tx, user, line, item.quantity).await?;
        }
        audit(&mut tx, &ctx, ws, AuditEvent::TradeCreate, "delivery", delivery,
            json!({"shipment_id": id, "quantity": item.quantity, "status": status})).await?;
        ids.push(delivery);
    }
    let mut kegs = Vec::new();
    if !body.delivered_container_ids.is_empty() || !body.collected_container_ids.is_empty() {
        let customer = stop
            .customer_id
            .ok_or_else(|| issue("/stop_id", "stop_without_customer"))?;
        let products: Vec<Uuid> = body
            .items
            .iter()
            .filter(|i| i.quantity > 0)
            .map(|i| i.finished_product_id)
            .collect();
        kegs = keg_tracking::collect(
            &mut tx,
            &ctx,
            ws,
            customer,
            &body.collected_container_ids,
            None,
        )
        .await?;
        kegs.extend(
            keg_tracking::send(
                &mut tx,
                &ctx,
                ws,
                customer,
                &body.delivered_container_ids,
                Some(&products),
                &deposit,
                Some(&shipment.number),
            )
            .await?,
        );
    }
    sqlx::query(
        "UPDATE shipment_stops SET status = 'departed', arrived_at = coalesce(arrived_at, now()), \
             departed_at = now(), updated_by = $2 WHERE id = $1",
    )
    .bind(stop_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let deliveries: Vec<Delivery> = sqlx::query_as(AssertSqlSafe(format!(
        "{DELIVERY_SQL} AND id = ANY($1) ORDER BY id"
    )))
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::CREATED,
        1,
        &DeliveryResult { deliveries, kegs },
    ))
}

/// Corrects the delivered quantity. The export then writes a correction row.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/deliveries/{id}/correction",
    tag = "shipments", operation_id = "delivery_correct",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Delivery"),
        ("If-Match" = String, Header, description = "Version")),
    request_body(content = CorrectDelivery,
        example = json!({"quantity": 3, "reason": "One keg came back"})),
    responses((status = 200, description = "Corrected", body = Delivery,
        example = delivery_example())))]
pub async fn delivery_correct(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<CorrectDelivery>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let reason = text("/reason", &body.reason, 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    let sql = format!("{DELIVERY_SQL} AND id = $1 FOR UPDATE");
    let before: Delivery = sqlx::query_as(AssertSqlSafe(sql))
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    let snapshot = serde_json::to_value(&before).unwrap_or_default();
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || snapshot)?;
    let loaded = before.quantity + before.returned_quantity;
    if !(0..=loaded).contains(&body.quantity) {
        return Err(issue("/quantity", "out_of_range"));
    }
    sqlx::query(
        "UPDATE deliveries SET quantity = $2, returned_quantity = $3, \
             status = CASE WHEN $2 = 0 THEN 'refused' WHEN $3 > 0 THEN 'partial' \
                 ELSE 'delivered' END, \
             receiver_note = CASE WHEN $3 > 0 THEN $4 END, updated_by = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(body.quantity)
    .bind(loaded - body.quantity)
    .bind(&reason)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let line: Option<Uuid> = sqlx::query_scalar(
        "SELECT substring(notes FROM 'order_line:([0-9a-f-]{36})')::uuid \
         FROM deliveries WHERE id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if let Some(line) = line {
        fulfil(&mut tx, ctx.identity.user_id, line, body.quantity - before.quantity).await?;
    }
    let after: Delivery = sqlx::query_as(AssertSqlSafe(format!("{DELIVERY_SQL} AND id = $1")))
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeUpdate, "delivery", id,
        json!({"from": before.quantity, "to": after.quantity})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, after.version, &after))
}

/// Ends the trip. Returned goods go back to stock; a shortage needs a reason.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/close",
    tag = "shipments", operation_id = "shipment_close",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    request_body(content = CloseBody, example = json!({"returns": []})),
    responses((status = 200, description = "Completed", body = ShipmentDetail,
        example = detail_example())))]
pub async fn shipment_close(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CloseBody>,
) -> ApiResult<axum::Json<ShipmentDetail>> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let user = ctx.identity.user_id;
    let reason = optional("/difference_reason", body.difference_reason.as_deref(), 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, true).await?;
    if shipment.status != "in_transit" {
        return Err(conflict("/status", "not_in_transit"));
    }
    let balance = balance_of(&mut tx, id).await?;
    if body
        .returns
        .iter()
        .any(|r| !balance.iter().any(|b| b.finished_product_id == r.finished_product_id))
    {
        return Err(issue("/returns", "reference_not_found"));
    }
    let mut short = false;
    for product in &balance {
        let back: i64 = body
            .returns
            .iter()
            .filter(|r| r.finished_product_id == product.finished_product_id)
            .map(|r| r.quantity.max(0))
            .sum();
        if back > product.loaded - product.delivered {
            return Err(issue("/returns", "exceeds_loaded"));
        }
        short |= back < product.loaded - product.delivered;
        // Back into the lots that left, newest expiry first.
        let shipped: Vec<(Uuid, i64)> = sqlx::query_as(
            "SELECT m.lot_id, (-sum(m.quantity))::bigint FROM finished_goods_movements m \
             JOIN finished_goods_lots f ON f.id = m.lot_id \
             WHERE m.reference_id = $1 AND m.kind = 'ship' AND f.finished_product_id = $2 \
             GROUP BY m.lot_id, f.expires_on ORDER BY f.expires_on DESC NULLS FIRST",
        )
        .bind(id)
        .bind(product.finished_product_id)
        .fetch_all(&mut *tx)
        .await?;
        let mut left = back;
        for (lot, quantity) in shipped {
            let put = left.min(quantity);
            if put > 0 {
                move_stock(&mut tx, ws, user, lot, "return", put, id).await?;
                left -= put;
            }
        }
    }
    if short {
        let Some(reason) = &reason else {
            return Err(issue("/difference_reason", "required"));
        };
        sqlx::query(
            "UPDATE shipments SET notes = concat_ws(E'\\n', notes, 'difference: ' || $2) \
             WHERE id = $1",
        )
        .bind(id)
        .bind(reason)
        .execute(&mut *tx)
        .await?;
        audit(&mut tx, &ctx, ws, AuditEvent::TradeStateChange, "shipment_difference", id,
            json!({"approved_by": user})).await?;
    }
    set_status(&mut tx, &ctx, ws, id, "completed").await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    let out = detail(&mut tx, shipment).await?;
    tx.commit().await?;
    Ok(axum::Json(out))
}

/// Cancels a trip that has not left.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/shipments/{id}/cancel",
    tag = "shipments", operation_id = "shipment_cancel",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trip")),
    request_body(content = CancelBody, example = json!({"reason": "Vehicle broken"})),
    responses((status = 200, description = "Cancelled", body = Shipment,
        example = shipment_example("cancelled"))))]
pub async fn shipment_cancel(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CancelBody>,
) -> ApiResult<axum::Json<Shipment>> {
    ensure_ws(&ctx, ws)?;
    require_planner(&ctx)?;
    let reason = text("/reason", &body.reason, 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_open(&fetch_shipment(&mut tx, &ctx, id, true).await?)?;
    sqlx::query(
        "UPDATE shipments SET notes = concat_ws(E'\\n', notes, 'cancelled: ' || $2) \
         WHERE id = $1",
    )
    .bind(id)
    .bind(&reason)
    .execute(&mut *tx)
    .await?;
    set_status(&mut tx, &ctx, ws, id, "cancelled").await?;
    let shipment = fetch_shipment(&mut tx, &ctx, id, false).await?;
    tx.commit().await?;
    Ok(axum::Json(shipment))
}

// --- registry entry ----------------------------------------------------------------------

fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/vehicles"), post(vehicle_create))
            .route(&format!("{WS}/shipments"), post(shipment_create))
            .route(&format!("{WS}/shipments/{{id}}/stops"), post(shipmentstop_create))
            .route(
                &format!("{WS}/shipments/{{id}}/stops/order"),
                post(shipmentstop_reorder),
            )
            .route(&format!("{WS}/shipments/{{id}}/lines"), post(shipmentline_create))
            .route(&format!("{WS}/shipments/{{id}}/loading"), post(shipment_load))
            .route(&format!("{WS}/shipments/{{id}}/depart"), post(shipment_depart))
            .route(
                &format!("{WS}/shipments/{{id}}/stops/{{stop_id}}/deliveries"),
                post(delivery_create),
            )
            .route(&format!("{WS}/shipments/{{id}}/close"), post(shipment_close))
            .route(&format!("{WS}/shipments/{{id}}/cancel"), post(shipment_cancel)),
    );
    let others = Router::new()
        .route(&format!("{WS}/vehicles"), get(vehicle_list))
        .route(&format!("{WS}/vehicles/{{id}}"), patch(vehicle_update))
        .route(&format!("{WS}/shipment-candidates"), get(shipmentcandidate_list))
        .route(&format!("{WS}/shipments"), get(shipment_list))
        .route(
            &format!("{WS}/shipments/{{id}}"),
            get(shipment_get).patch(shipment_update),
        )
        .route(
            &format!("{WS}/shipments/{{id}}/lines/{{line_id}}"),
            delete(shipmentline_remove),
        )
        .route(&format!("{WS}/deliveries/{{id}}/correction"), post(delivery_correct));
    authenticated(state, creates.merge(others))
}

pub(crate) mod spec {
    use crate::concurrency::Concurrency::{Append, Optimistic};
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    pub(crate) const READ: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    pub(crate) const CREATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        IdempotencyMismatch,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    pub(crate) const UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        PreconditionRequired,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    const VIEW: Option<&str> = Some("sales.view");
    const PLAN: Option<&str> = Some("warehouse.manage");
    const DELIVER: Option<&str> = Some("delivery.perform");

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("vehicle_list", VIEW, None, READ),
        file_op("vehicle_create", PLAN, Some(Append), CREATE),
        file_op("vehicle_update", PLAN, Some(Optimistic), UPDATE),
        file_op("shipmentcandidate_list", PLAN, None, READ),
        file_op("shipment_list", VIEW, None, READ),
        file_op("shipment_create", PLAN, Some(Append), CREATE),
        file_op("shipment_get", VIEW, None, READ),
        file_op("shipment_update", PLAN, Some(Optimistic), UPDATE),
        file_op("shipmentstop_create", PLAN, Some(Append), CREATE),
        file_op("shipmentstop_reorder", PLAN, Some(Append), CREATE),
        file_op("shipmentline_create", PLAN, Some(Append), CREATE),
        file_op("shipmentline_remove", PLAN, Some(Append), UPDATE),
        file_op("shipment_load", PLAN, Some(Append), CREATE),
        file_op("shipment_depart", DELIVER, Some(Append), CREATE),
        file_op("delivery_create", DELIVER, Some(Append), CREATE),
        file_op("delivery_correct", PLAN, Some(Optimistic), UPDATE),
        file_op("shipment_close", PLAN, Some(Append), CREATE),
        file_op("shipment_cancel", PLAN, Some(Append), CREATE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        vehicle_list,
        vehicle_create,
        vehicle_update,
        shipmentcandidate_list,
        shipment_list,
        shipment_create,
        shipment_get,
        shipment_update,
        shipmentstop_create,
        shipmentstop_reorder,
        shipmentline_create,
        shipmentline_remove,
        shipment_load,
        shipment_depart,
        delivery_create,
        delivery_correct,
        shipment_close,
        shipment_cancel
    ),
    tags((name = "shipments", description = "Vehicles, trips, loading and delivery"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "shipments",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
