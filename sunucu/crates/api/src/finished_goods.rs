//! Finished goods stock (#2268, migration 0300): lots, the movement ledger, FEFO, blocking,
//! trace and blind count.
//!
//! A lot comes from one packaging run line, and one line gives one lot. The quantity of a lot
//! changes only through a movement row. Available stock is the quantity of a `sellable` lot that
//! is not expired, minus the active reservations. When a lot loses stock or leaves `sellable`,
//! the newest reservations are released, so a reservation never exceeds the stock.
//!
//! Permissions: `sales.view`, `packaging.view` or `warehouse.manage` reads the stock.
//! `warehouse.manage` makes lots, movements and counts. `warehouse.manage` or `release.approve`
//! changes the status of a lot. Lot rows are locked in `id` order.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use db::AuditEvent;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    authz::Permission,
    concurrency,
    context::RequestContext,
    customers::{audit, db_error, ensure_live, need, opt_text, precondition, text},
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue},
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
};

const READERS: &[Permission] = &[
    Permission::SalesView,
    Permission::PackagingView,
    Permission::WarehouseManage,
];
const TRACERS: &[Permission] = &[
    Permission::SalesView,
    Permission::WarehouseManage,
    Permission::ReleaseApprove,
];

/// Requires one of the permissions.
fn need_any(ctx: &RequestContext, permissions: &[Permission]) -> ApiResult<()> {
    if permissions.iter().any(|p| ctx.can(*p)) {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

// --- representations -----------------------------------------------------------------------

/// A finished goods lot with its stock figures.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct FinishedLot {
    /// Identifier.
    pub id: Uuid,
    /// The packaging run line of the lot.
    pub packaging_run_line_id: Uuid,
    /// The product.
    pub finished_product_id: Option<Uuid>,
    /// Lot code of the packaging run line.
    pub lot_code: String,
    /// When it was packaged.
    pub packaged_at: DateTime<Utc>,
    /// Best-before day.
    pub expires_on: Option<NaiveDate>,
    /// The warehouse.
    pub warehouse_id: Option<Uuid>,
    /// `quarantine`, `sellable`, `blocked` or `destroyed`.
    pub status: String,
    /// Packs on hand.
    pub quantity: i64,
    /// Packs reserved for orders.
    pub reserved: i64,
    /// Packs that a new order can take.
    pub available: i64,
    /// Record version (`ETag`).
    pub version: i64,
}

/// Active reservations of the lot `l`.
const RESERVED: &str = "coalesce((SELECT sum(r.quantity) FROM sales_order_reservations r \
    WHERE r.finished_goods_lot_id = l.id AND r.status = 'active' AND r.deleted_at IS NULL), 0)\
    ::bigint";

/// The lot can be sold today.
pub(crate) const SELLABLE: &str =
    "l.status = 'sellable' AND (l.expires_on IS NULL OR l.expires_on >= current_date)";

fn lot_sql() -> String {
    format!(
        "SELECT l.id, l.packaging_run_line_id, l.finished_product_id, l.lot_code, \
             l.packaged_at, l.expires_on, l.warehouse_id, l.status, \
             l.quantity::bigint AS quantity, {RESERVED} AS reserved, \
             CASE WHEN {SELLABLE} THEN l.quantity - {RESERVED} ELSE 0 END::bigint AS available, \
             l.version \
         FROM finished_goods_lots l WHERE l.deleted_at IS NULL"
    )
}

/// One movement of the ledger.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct LotMovement {
    /// Identifier.
    pub id: Uuid,
    /// `produce`, `ship`, `return`, `adjust`, `count` or `destroy`.
    pub kind: String,
    /// Signed number of packs.
    pub quantity: i64,
    /// When it happened.
    pub occurred_at: DateTime<Utc>,
    /// Reason.
    pub reason: Option<String>,
}

/// A lot with its latest movements.
#[derive(Debug, Serialize, ToSchema)]
pub struct FinishedLotDetail {
    /// The lot.
    pub lot: FinishedLot,
    /// The last 100 movements, newest first.
    pub movements: Vec<LotMovement>,
}

/// Stock totals of one product.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ProductStock {
    /// The product.
    pub finished_product_id: Option<Uuid>,
    /// Packs on hand.
    pub on_hand: i64,
    /// Packs reserved.
    pub reserved: i64,
    /// Packs available.
    pub available: i64,
}

/// Stock by lot, with totals by product over the whole filter.
#[derive(Debug, Serialize, ToSchema)]
pub struct FinishedStock {
    /// Lots of this page.
    pub items: Vec<FinishedLot>,
    /// Cursor of the next page.
    pub next_cursor: Option<String>,
    /// Totals by product.
    pub products: Vec<ProductStock>,
}

/// One lot to take.
#[derive(Debug, Serialize, ToSchema)]
pub struct FefoPick {
    /// The lot.
    pub lot_id: Uuid,
    /// Lot code.
    pub lot_code: String,
    /// Best-before day.
    pub expires_on: Option<NaiveDate>,
    /// Packs to take.
    pub quantity: i64,
}

/// The first-expiry-first-out suggestion.
#[derive(Debug, Serialize, ToSchema)]
pub struct FefoSuggestion {
    /// Lots in the order to take them.
    pub picks: Vec<FefoPick>,
    /// Packs that no lot can give.
    pub shortage: i64,
}

/// An order that holds or used stock of the lot.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct TracedOrder {
    /// Order.
    pub order_id: Uuid,
    /// Order number.
    pub order_no: String,
    /// Order status.
    pub status: String,
    /// Customer.
    pub customer_id: Uuid,
    /// Customer name.
    pub customer_name: String,
    /// Packs of this lot.
    pub quantity: i64,
}

/// A container filled from the lot that went to a customer.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct TracedContainer {
    /// Container.
    pub container_id: Uuid,
    /// Customer.
    pub customer_id: Uuid,
    /// Customer name.
    pub customer_name: String,
    /// Delivery time.
    pub delivered_at: DateTime<Utc>,
    /// `with_customer`, `returned`, `lost` or `void`.
    pub status: String,
}

/// A shipment stop that loaded the lot.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct TracedShipment {
    /// Shipment number.
    pub shipment_number: String,
    /// Name of the stop.
    pub stop_name: String,
    /// Packs loaded.
    pub quantity: f64,
}

/// Where a lot went.
#[derive(Debug, Serialize, ToSchema)]
pub struct LotTrace {
    /// The lot.
    pub lot: FinishedLot,
    /// Orders.
    pub orders: Vec<TracedOrder>,
    /// Containers at or once at a customer.
    pub containers: Vec<TracedContainer>,
    /// Shipments.
    pub shipments: Vec<TracedShipment>,
}

/// A lot to count. It holds no quantity, so the count is blind.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct CountSheetRow {
    /// Lot.
    pub lot_id: Uuid,
    /// Lot code.
    pub lot_code: String,
    /// Product.
    pub finished_product_id: Option<Uuid>,
    /// Best-before day.
    pub expires_on: Option<NaiveDate>,
}

/// The lots of a warehouse.
#[derive(Debug, Serialize, ToSchema)]
pub struct CountSheet {
    /// Rows.
    pub items: Vec<CountSheetRow>,
}

/// The result of one counted lot.
#[derive(Debug, Serialize, ToSchema)]
pub struct CountResultLine {
    /// Lot.
    pub lot_id: Uuid,
    /// Packs in the ledger before the count.
    pub expected: i64,
    /// Packs counted.
    pub counted: i64,
    /// `counted - expected`.
    pub difference: i64,
    /// Reserved packs that the count released.
    pub released_reservations: i64,
}

/// The result of a count.
#[derive(Debug, Serialize, ToSchema)]
pub struct CountResult {
    /// Identifier of the count; the movements refer to it.
    pub count_id: Uuid,
    /// One row for each lot.
    pub lines: Vec<CountResultLine>,
}

// --- requests ------------------------------------------------------------------------------

/// Filter of the stock list.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct StockFilter {
    /// Only this product.
    pub product_id: Option<Uuid>,
    /// Only this warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Only this status.
    pub status: Option<String>,
}

/// Query of the FEFO suggestion.
#[derive(Debug, Deserialize, ToSchema)]
pub struct FefoQuery {
    /// Product.
    pub product_id: Uuid,
    /// Packs wanted.
    pub quantity: i64,
    /// Only this warehouse.
    pub warehouse_id: Option<Uuid>,
}

/// Query of the count sheet.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CountSheetQuery {
    /// Warehouse.
    pub warehouse_id: Uuid,
}

/// Body of a lot entry.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateLot {
    /// The packaging run line.
    pub packaging_run_line_id: Uuid,
    /// Product; required when the line names none.
    pub finished_product_id: Option<Uuid>,
    /// Warehouse.
    pub warehouse_id: Uuid,
    /// Packs received by hand count; default: the quantity of the line.
    pub quantity: Option<i32>,
    /// Best-before day; default: packaging day plus shelf life.
    pub expires_on: Option<NaiveDate>,
}

/// Body of a manual movement.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateLotMovement {
    /// `adjust` (signed), `return` (positive) or `destroy` (positive: packs destroyed).
    pub kind: String,
    /// Packs.
    pub quantity: i32,
    /// Why.
    pub reason: String,
}

/// Body of a status change.
#[derive(Debug, Deserialize, ToSchema)]
pub struct LotStatusBody {
    /// `quarantine`, `sellable`, `blocked` or `destroyed`.
    pub status: String,
    /// Required for `blocked` and `destroyed`.
    pub reason: Option<String>,
}

/// One counted lot.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CountLine {
    /// Lot.
    pub lot_id: Uuid,
    /// Packs counted.
    pub counted: i32,
}

/// Body of a count.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateCount {
    /// Warehouse.
    pub warehouse_id: Uuid,
    /// Counted lots.
    pub lines: Vec<CountLine>,
}

// --- ledger --------------------------------------------------------------------------------

async fn fetch_lot(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<FinishedLot> {
    if lock {
        sqlx::query("SELECT 1 FROM finished_goods_lots WHERE id = $1 FOR UPDATE")
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query_as(sqlx::AssertSqlSafe(format!("{} AND l.id = $1", lot_sql())))
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

struct Movement<'a> {
    lot: Uuid,
    kind: &'a str,
    quantity: i64,
    reason: Option<&'a str>,
    count: Option<Uuid>,
}

async fn insert_movement(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    m: Movement<'_>,
) -> ApiResult<()> {
    let quantity = i32::try_from(m.quantity).map_err(|_| issue("/quantity", "out_of_range"))?;
    sqlx::query(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity, \
             reason, reference_kind, reference_id, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, \
             CASE WHEN $7::uuid IS NOT NULL THEN 'count' END, $7, $8)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(m.lot)
    .bind(m.kind)
    .bind(quantity)
    .bind(m.reason)
    .bind(m.count)
    .bind(user)
    .execute(tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        // The check `quantity >= 0` of the lot.
        Some("23514") => conflict("/quantity", "insufficient_stock"),
        _ => db_error(e),
    })?;
    Ok(())
}

/// Releases the newest active reservations of a locked lot until they fit into `limit` packs.
/// Returns the released number of packs.
async fn trim_reservations(
    tx: &mut PgConnection,
    lot: Uuid,
    limit: i64,
    user: Uuid,
) -> ApiResult<i64> {
    let rows: Vec<(Uuid, i64)> = sqlx::query_as(
        "SELECT id, quantity::bigint FROM sales_order_reservations \
         WHERE finished_goods_lot_id = $1 AND status = 'active' AND deleted_at IS NULL \
         ORDER BY reserved_at DESC, id DESC FOR UPDATE",
    )
    .bind(lot)
    .fetch_all(&mut *tx)
    .await?;
    let mut excess = rows.iter().map(|r| r.1).sum::<i64>() - limit;
    let mut released = 0;
    for (id, quantity) in rows {
        if excess <= 0 {
            break;
        }
        let take = quantity.min(excess);
        sqlx::query(
            "UPDATE sales_order_reservations SET \
                 status = CASE WHEN quantity = $2 THEN 'released' ELSE status END, \
                 released_at = CASE WHEN quantity = $2 THEN now() END, \
                 quantity = CASE WHEN quantity = $2 THEN quantity ELSE quantity - $2 END, \
                 updated_by = $3 WHERE id = $1",
        )
        .bind(id)
        .bind(take)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
        excess -= take;
        released += take;
    }
    Ok(released)
}

// --- examples ------------------------------------------------------------------------------

fn lot_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000201",
        "packaging_run_line_id": "0192f1c07a3b70008000000000000202",
        "finished_product_id": "0192f1c07a3b70008000000000000203", "lot_code": "P-1",
        "packaged_at": "2026-12-01T10:00:00Z", "expires_on": "2027-06-01",
        "warehouse_id": "0192f1c07a3b70008000000000000204", "status": "sellable",
        "quantity": 100, "reserved": 10, "available": 90, "version": 3})
}

// --- handlers ------------------------------------------------------------------------------

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-goods/stock",
    tag = "finished goods", operation_id = "finishedstock_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("product_id" = Option<Uuid>, Query, description = "Only this product"),
        ("warehouse_id" = Option<Uuid>, Query, description = "Only this warehouse"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("limit" = Option<u32>, Query, description = "Page size"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "Lots and totals", body = FinishedStock,
        example = json!({"items": [lot_example()], "next_cursor": null,
            "products": [{"finished_product_id": "0192f1c07a3b70008000000000000203",
                "on_hand": 100, "reserved": 10, "available": 90}]}))))]
pub async fn finishedstock_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<StockFilter>,
) -> ApiResult<Json<FinishedStock>> {
    need_any(&ctx, READERS)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let base = lot_sql();
    let filtered = format!(
        "{base} AND ($1::uuid IS NULL OR l.finished_product_id = $1) \
         AND ($2::uuid IS NULL OR l.warehouse_id = $2) AND ($3::text IS NULL OR l.status = $3)"
    );
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<FinishedLot> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{filtered} AND ($4::uuid IS NULL OR l.id {cmp} $4) ORDER BY l.id {dir} LIMIT $5"
    )))
    .bind(filter.product_id)
    .bind(filter.warehouse_id)
    .bind(&filter.status)
    .bind(paging.id)
    .bind(i64::from(paging.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    let products: Vec<ProductStock> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT finished_product_id, sum(quantity)::bigint AS on_hand, \
             sum(reserved)::bigint AS reserved, sum(available)::bigint AS available \
         FROM ({filtered}) s GROUP BY finished_product_id ORDER BY finished_product_id"
    )))
    .bind(filter.product_id)
    .bind(filter.warehouse_id)
    .bind(&filter.status)
    .fetch_all(&mut *tx)
    .await?;
    let page = Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id));
    Ok(Json(FinishedStock {
        items: page.items,
        next_cursor: page.next_cursor,
        products,
    }))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-goods/lots/{id}",
    tag = "finished goods", operation_id = "finishedlot_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot")),
    responses((status = 200, description = "The lot and its movements", body = FinishedLotDetail,
            example = json!({"lot": lot_example(), "movements": [{
                "id": "0192f1c07a3b70008000000000000205", "kind": "produce", "quantity": 100,
                "occurred_at": "2026-12-01T10:00:00Z", "reason": null}]})),
        (status = 304, description = "Not modified")))]
pub async fn finishedlot_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    need_any(&ctx, READERS)?;
    let mut tx = ctx.begin(&state.db).await?;
    let lot = fetch_lot(&mut tx, id, false).await?;
    let movements: Vec<LotMovement> = sqlx::query_as(
        "SELECT id, kind, quantity::bigint AS quantity, occurred_at, reason \
         FROM finished_goods_movements WHERE lot_id = $1 \
         ORDER BY occurred_at DESC, id DESC LIMIT 100",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let version = lot.version;
    Ok(concurrency::conditional_get(
        &headers,
        version,
        &FinishedLotDetail { lot, movements },
    ))
}

#[derive(FromRow)]
struct RunLine {
    package_type_id: Uuid,
    quantity: i32,
    lot_code: String,
    finished_product_id: Option<Uuid>,
    work_order_id: Option<Uuid>,
    packaged_at: DateTime<Utc>,
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/finished-goods/lots",
    tag = "finished goods", operation_id = "finishedlot_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreateLot,
    responses((status = 201, description = "The new lot (in quarantine)", body = FinishedLot,
        example = json!(lot_example()))))]
pub async fn finishedlot_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CreateLot>,
) -> ApiResult<Response> {
    need(&ctx, Permission::WarehouseManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let line: RunLine = sqlx::query_as(
        "SELECT l.package_type_id, l.quantity, l.lot_code, l.finished_product_id, \
             l.work_order_id, r.packaged_at \
         FROM packaging_run_lines l JOIN packaging_runs r ON r.id = l.run_id \
         WHERE l.id = $1 AND l.deleted_at IS NULL FOR UPDATE OF l",
    )
    .bind(body.packaging_run_line_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| issue("/packaging_run_line_id", "reference_not_found"))?;
    if line.finished_product_id.is_some()
        && body.finished_product_id.is_some()
        && line.finished_product_id != body.finished_product_id
    {
        return Err(issue("/finished_product_id", "invalid_value"));
    }
    let product = line
        .finished_product_id
        .or(body.finished_product_id)
        .ok_or_else(|| issue("/finished_product_id", "required"))?;
    let (package_type, shelf_life): (Uuid, Option<i32>) = sqlx::query_as(
        "SELECT package_type_id, shelf_life_days FROM finished_products \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(product)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| issue("/finished_product_id", "reference_not_found"))?;
    if package_type != line.package_type_id {
        return Err(issue("/finished_product_id", "package_type_mismatch"));
    }
    ensure_live(&mut tx, "warehouses", body.warehouse_id, "/warehouse_id").await?;
    let quantity = body.quantity.unwrap_or(line.quantity);
    if quantity <= 0 || quantity > line.quantity {
        return Err(issue("/quantity", "out_of_range"));
    }
    let expires_on = body.expires_on.or_else(|| {
        let days = u64::try_from(shelf_life?).ok()?;
        line.packaged_at
            .date_naive()
            .checked_add_days(chrono::Days::new(days))
    });
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
             finished_product_id, lot_code, packaged_at, expires_on, warehouse_id, \
             work_order_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.packaging_run_line_id)
    .bind(product)
    .bind(&line.lot_code)
    .bind(line.packaged_at)
    .bind(expires_on)
    .bind(body.warehouse_id)
    .bind(line.work_order_id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/packaging_run_line_id", "already_exists"),
        _ => db_error(e),
    })?;
    insert_movement(
        &mut tx,
        ws,
        user,
        Movement {
            lot: id,
            kind: "produce",
            quantity: i64::from(quantity),
            reason: None,
            count: None,
        },
    )
    .await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        "finished_goods_lot",
        id,
        json!({"quantity": quantity, "packaging_run_line_id": body.packaging_run_line_id}),
    )
    .await?;
    let lot = fetch_lot(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/finished-goods/lots/{id}"),
        lot.version,
        &lot,
    ))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/finished-goods/lots/{id}/movements",
    tag = "finished goods", operation_id = "finishedmovement_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreateLotMovement,
    responses((status = 201, description = "The lot after the movement", body = FinishedLot,
        example = json!(lot_example()))))]
pub async fn finishedmovement_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CreateLotMovement>,
) -> ApiResult<Response> {
    need(&ctx, Permission::WarehouseManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let reason = text("/reason", &body.reason, 500)?;
    let quantity = i64::from(body.quantity);
    let signed = match body.kind.as_str() {
        "adjust" if quantity != 0 => quantity,
        "return" if quantity > 0 => quantity,
        "destroy" if quantity > 0 => -quantity,
        "adjust" | "return" | "destroy" => return Err(issue("/quantity", "out_of_range")),
        _ => return Err(issue("/kind", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    let lot = fetch_lot(&mut tx, id, true).await?;
    if lot.status == "destroyed" {
        return Err(conflict("/status", "lot_destroyed"));
    }
    insert_movement(
        &mut tx,
        ws,
        user,
        Movement {
            lot: id,
            kind: &body.kind,
            quantity: signed,
            reason: Some(&reason),
            count: None,
        },
    )
    .await?;
    trim_reservations(&mut tx, id, lot.quantity + signed, user).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordUpdate,
        "finished_goods_lot",
        id,
        json!({"movement": body.kind, "quantity": signed}),
    )
    .await?;
    let after = fetch_lot(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/finished-goods/lots/{id}"),
        after.version,
        &after,
    ))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/finished-goods/lots/{id}/status",
    tag = "finished goods", operation_id = "finishedlot_status",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot"),
        ("If-Match" = String, Header, description = "Version of the lot")),
    request_body = LotStatusBody,
    responses((status = 200, description = "The lot", body = FinishedLot,
        example = json!(lot_example()))))]
pub async fn finishedlot_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<LotStatusBody>,
) -> ApiResult<Response> {
    need_any(
        &ctx,
        &[Permission::WarehouseManage, Permission::ReleaseApprove],
    )?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let status = body.status.as_str();
    if !matches!(status, "quarantine" | "sellable" | "blocked" | "destroyed") {
        return Err(issue("/status", "invalid_value"));
    }
    let reason = opt_text("/reason", body.reason.as_deref(), 500)?.filter(|r| !r.is_empty());
    if reason.is_none() && matches!(status, "blocked" | "destroyed") {
        return Err(issue("/reason", "required"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let lot = fetch_lot(&mut tx, id, true).await?;
    precondition(&ctx, &headers, lot.version, &lot)?;
    if lot.status == "destroyed" {
        return Err(conflict("/status", "lot_destroyed"));
    }
    if status != "sellable" {
        trim_reservations(&mut tx, id, 0, user).await?;
    }
    if status == "destroyed" && lot.quantity > 0 {
        insert_movement(
            &mut tx,
            ws,
            user,
            Movement {
                lot: id,
                kind: "destroy",
                quantity: -lot.quantity,
                reason: reason.as_deref(),
                count: None,
            },
        )
        .await?;
    }
    sqlx::query("UPDATE finished_goods_lots SET status = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(status)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordStatusChange,
        "finished_goods_lot",
        id,
        json!({"status": status}),
    )
    .await?;
    let after = fetch_lot(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        after.version,
        &after,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-goods/fefo",
    tag = "finished goods", operation_id = "finishedstock_suggest",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("product_id" = Uuid, Query, description = "Product"),
        ("quantity" = i64, Query, description = "Packs wanted"),
        ("warehouse_id" = Option<Uuid>, Query, description = "Only this warehouse")),
    responses((status = 200, description = "Lots to take, first expiry first",
        body = FefoSuggestion,
        example = json!({"picks": [{"lot_id": "0192f1c07a3b70008000000000000201",
            "lot_code": "P-1", "expires_on": "2027-06-01", "quantity": 10}], "shortage": 0}))))]
pub async fn finishedstock_suggest(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<FefoQuery>,
) -> ApiResult<Json<FefoSuggestion>> {
    need_any(&ctx, READERS)?;
    if query.quantity <= 0 {
        return Err(issue("quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let lots: Vec<FinishedLot> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{} AND l.finished_product_id = $1 AND ($2::uuid IS NULL OR l.warehouse_id = $2) \
           AND {SELLABLE} ORDER BY l.expires_on NULLS LAST, l.packaged_at, l.id",
        lot_sql()
    )))
    .bind(query.product_id)
    .bind(query.warehouse_id)
    .fetch_all(&mut *tx)
    .await?;
    let mut shortage = query.quantity;
    let mut picks = Vec::new();
    for lot in lots {
        let take = lot.available.min(shortage);
        if take <= 0 {
            continue;
        }
        shortage -= take;
        picks.push(FefoPick {
            lot_id: lot.id,
            lot_code: lot.lot_code,
            expires_on: lot.expires_on,
            quantity: take,
        });
    }
    Ok(Json(FefoSuggestion { picks, shortage }))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-goods/lots/{id}/trace",
    tag = "finished goods", operation_id = "finishedlot_trace",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot")),
    responses((status = 200, description = "Customers that hold or got the lot", body = LotTrace,
        example = json!({"lot": lot_example(), "orders": [{
            "order_id": "0192f1c07a3b70008000000000000206", "order_no": "SS-2026-00001",
            "status": "approved", "customer_id": "0192f1c07a3b70008000000000000101",
            "customer_name": "Harbor Bar", "quantity": 10}],
            "containers": [], "shipments": []}))))]
pub async fn finishedlot_trace(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<LotTrace>> {
    need_any(&ctx, TRACERS)?;
    let mut tx = ctx.begin(&state.db).await?;
    let lot = fetch_lot(&mut tx, id, false).await?;
    let orders: Vec<TracedOrder> = sqlx::query_as(
        "SELECT o.id AS order_id, o.order_no, o.status, c.id AS customer_id, \
             c.name AS customer_name, sum(r.quantity)::bigint AS quantity \
         FROM sales_order_reservations r \
         JOIN sales_order_lines n ON n.id = r.sales_order_line_id \
         JOIN sales_orders o ON o.id = n.order_id \
         JOIN customers c ON c.id = o.customer_id \
         WHERE r.finished_goods_lot_id = $1 AND r.status <> 'released' AND r.deleted_at IS NULL \
         GROUP BY o.id, o.order_no, o.status, c.id, c.name ORDER BY o.order_no",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let containers: Vec<TracedContainer> = sqlx::query_as(
        "SELECT p.container_id, c.id AS customer_id, c.name AS customer_name, p.delivered_at, \
             p.status \
         FROM container_lot_links k \
         JOIN customer_container_positions p ON p.container_id = k.container_id \
              AND p.delivered_at >= k.created_at AND p.deleted_at IS NULL \
              AND p.status <> 'void' \
         JOIN customers c ON c.id = p.customer_id \
         WHERE k.finished_goods_lot_id = $1 AND k.kind = 'fill' \
           AND NOT EXISTS (SELECT 1 FROM container_lot_links x WHERE x.reverses_id = k.id) \
           AND NOT EXISTS (SELECT 1 FROM container_lot_links n \
               WHERE n.container_id = k.container_id AND n.kind = 'fill' \
                 AND n.created_at > k.created_at AND n.created_at <= p.delivered_at) \
         ORDER BY p.delivered_at, p.container_id",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let shipments: Vec<TracedShipment> = sqlx::query_as(
        "SELECT s.number AS shipment_number, t.name AS stop_name, \
             sum(n.quantity)::float8 AS quantity \
         FROM shipment_load_lines n \
         JOIN shipments s ON s.id = n.shipment_id \
         JOIN shipment_stops t ON t.id = n.stop_id \
         WHERE n.finished_product_id = $1 AND n.lot_code = $2 AND n.deleted_at IS NULL \
           AND s.status <> 'cancelled' \
         GROUP BY s.number, t.name ORDER BY s.number, t.name",
    )
    .bind(lot.finished_product_id)
    .bind(&lot.lot_code)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(LotTrace {
        lot,
        orders,
        containers,
        shipments,
    }))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-goods/count-sheet",
    tag = "finished goods", operation_id = "finishedcount_sheet",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("warehouse_id" = Uuid, Query, description = "Warehouse")),
    responses((status = 200, description = "Lots to count, without quantities",
        body = CountSheet,
        example = json!({"items": [{"lot_id": "0192f1c07a3b70008000000000000201",
            "lot_code": "P-1", "finished_product_id": "0192f1c07a3b70008000000000000203",
            "expires_on": "2027-06-01"}]}))))]
pub async fn finishedcount_sheet(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<CountSheetQuery>,
) -> ApiResult<Json<CountSheet>> {
    need(&ctx, Permission::WarehouseManage)?;
    let mut tx = ctx.begin(&state.db).await?;
    let items: Vec<CountSheetRow> = sqlx::query_as(
        "SELECT id AS lot_id, lot_code, finished_product_id, expires_on \
         FROM finished_goods_lots WHERE warehouse_id = $1 AND deleted_at IS NULL \
           AND status <> 'destroyed' ORDER BY lot_code, id",
    )
    .bind(query.warehouse_id)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(CountSheet { items }))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/finished-goods/counts",
    tag = "finished goods", operation_id = "finishedcount_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreateCount,
    responses((status = 201, description = "Differences, written as count movements",
        body = CountResult,
        example = json!({"count_id": "0192f1c07a3b70008000000000000207", "lines": [{
            "lot_id": "0192f1c07a3b70008000000000000201", "expected": 100, "counted": 98,
            "difference": -2, "released_reservations": 0}]}))))]
pub async fn finishedcount_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(mut body): ApiJson<CreateCount>,
) -> ApiResult<Response> {
    need(&ctx, Permission::WarehouseManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    crate::ensure_bulk_len("/lines", body.lines.len())?;
    body.lines.sort_by_key(|l| l.lot_id);
    if body.lines.windows(2).any(|w| w[0].lot_id == w[1].lot_id) {
        return Err(issue("/lines", "duplicate"));
    }
    let count_id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    let mut lines = Vec::with_capacity(body.lines.len());
    for line in &body.lines {
        if line.counted < 0 {
            return Err(issue("/lines/counted", "out_of_range"));
        }
        let lot = fetch_lot(&mut tx, line.lot_id, true).await?;
        if lot.warehouse_id != Some(body.warehouse_id) || lot.status == "destroyed" {
            return Err(ApiError::new(ErrorCode::Conflict).with_errors(vec![
                FieldIssue::new("/lines/lot_id", "not_in_warehouse")
                    .with_params(json!({"lot_id": line.lot_id})),
            ]));
        }
        let counted = i64::from(line.counted);
        let difference = counted - lot.quantity;
        let mut released = 0;
        if difference != 0 {
            insert_movement(
                &mut tx,
                ws,
                user,
                Movement {
                    lot: lot.id,
                    kind: "count",
                    quantity: difference,
                    reason: None,
                    count: Some(count_id),
                },
            )
            .await?;
            released = trim_reservations(&mut tx, lot.id, counted, user).await?;
        }
        lines.push(CountResultLine {
            lot_id: lot.id,
            expected: lot.quantity,
            counted,
            difference,
            released_reservations: released,
        });
    }
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        "finished_goods_count",
        count_id,
        json!({"lots": lines.len(),
            "differences": lines.iter().filter(|l| l.difference != 0).count()}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/finished-goods/counts"),
        1,
        &CountResult { count_id, lines },
    ))
}

// --- registry entry ------------------------------------------------------------------------

fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/finished-goods";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/lots"), post(finishedlot_create))
            .route(
                &format!("{WS}/lots/{{id}}/movements"),
                post(finishedmovement_create),
            )
            .route(&format!("{WS}/counts"), post(finishedcount_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/stock"), get(finishedstock_list))
        .route(&format!("{WS}/fefo"), get(finishedstock_suggest))
        .route(&format!("{WS}/count-sheet"), get(finishedcount_sheet))
        .route(&format!("{WS}/lots/{{id}}"), get(finishedlot_get))
        .route(
            &format!("{WS}/lots/{{id}}/status"),
            post(finishedlot_status),
        )
        .route(&format!("{WS}/lots/{{id}}/trace"), get(finishedlot_trace));
    crate::authenticated(state, creates.merge(others))
}

/// Operation specs of this module.
mod spec {
    use crate::concurrency::Concurrency;
    use crate::customers::spec::{CREATE, READ, UPDATE};
    use crate::openapi::{OperationSpec, file_op};

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("finishedstock_list", Some("sales.view"), None, READ),
        file_op("finishedstock_suggest", Some("sales.view"), None, READ),
        file_op("finishedlot_get", Some("sales.view"), None, READ),
        file_op("finishedlot_trace", Some("sales.view"), None, READ),
        file_op(
            "finishedlot_create",
            Some("warehouse.manage"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "finishedlot_status",
            Some("warehouse.manage"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "finishedmovement_create",
            Some("warehouse.manage"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("finishedcount_sheet", Some("warehouse.manage"), None, READ),
        file_op(
            "finishedcount_create",
            Some("warehouse.manage"),
            Some(Concurrency::Append),
            CREATE,
        ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        finishedstock_list,
        finishedstock_suggest,
        finishedlot_get,
        finishedlot_create,
        finishedlot_status,
        finishedlot_trace,
        finishedmovement_create,
        finishedcount_sheet,
        finishedcount_create
    ),
    components(schemas(
        FinishedLot,
        FinishedLotDetail,
        LotMovement,
        ProductStock,
        FinishedStock,
        StockFilter,
        FefoQuery,
        FefoPick,
        FefoSuggestion,
        TracedOrder,
        TracedContainer,
        TracedShipment,
        LotTrace,
        CountSheetQuery,
        CountSheetRow,
        CountSheet,
        CreateLot,
        CreateLotMovement,
        LotStatusBody,
        CountLine,
        CreateCount,
        CountResultLine,
        CountResult
    )),
    tags((name = "finished goods", description = "Finished lots, ledger, FEFO, trace and count"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "finished_goods",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
